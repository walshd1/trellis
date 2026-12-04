/* Fuzz target "server": the sync server (server/src/app.js) on a temporary data directory, in this process, with shared
 * spaces on. Setup plants a canary library under token B (a task, a project, a page and an attachment whose names hold
 * CANARY) and makes token A's secrets (MCP connector, calendar feed, capture token) and a space. Each input is one HTTP
 * request built from a route table (sync data, records, attachments, search, capture, publish, models, devices, recovery,
 * convert, spaces, CalDAV, MCP, calendar feed, /p/ pages, pairing) with its method, path (ids, traversal, encodings, very
 * long segments), authentication (A, none, a bad token, a capture token, Basic), headers and body (JSON, text, bytes,
 * huge) mutated. Routes that call out to the network (integrations, OAuth, push, hooks, link previews, Unsplash, WebDAV,
 * feeds) and streams (live, events, signal) are left out.
 * Inputs {route, method, path, auth, ctype, body, headers}; corpus: the route table.
 * Properties: an answer within the timeout (no hang), never a 5xx (the server's logged error is the failure message), no
 * stack trace or file path in a body; nothing of token B's library in an answer to anyone else (CANARY); no request
 * without valid credentials (no token, a bad one, no secret in the path) changes A's or B's library.
 * Node only, mode "main" (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const SERVER = path.join(__dirname, "..", "..", "..", "server");
const { assert, PropertyError } = require("../lib/check.js");

const TOKEN_A = "token-alpha-0123456789abcdef", TOKEN_B = "token-bravo-0123456789abcdef";
const CANARY = "CANARY-B-7f3a9c";
let S = null; // {app, base, dataDir, secrets, errors, digest()}

/** The route table: [method, path template, body] (templates: {MCP} {CAL} {SPACE} {PUB} {TASK_A} {TASK_B} {ATT_B}). */
const ROUTES = [
  ["GET", "/v1/data", null], ["PUT", "/v1/data", { format: "trellis-sync", version: 1, deviceId: "fz", tasks: { tf1: { id: "tf1", title: "fuzz", updatedAt: 5 } }, projects: {}, settings: {}, tombstones: {} }],
  ["PUT", "/v1/data?delta=fz1:0&dk=fuzz-key-0000000001", { format: "trellis-sync", version: 1, tasks: {} }], ["GET", "/v1/data?vector=1", null],
  ["GET", "/v1/tasks", null], ["POST", "/v1/tasks", { title: "Buy milk", input: "Call mom tomorrow #home @phone !2" }], ["GET", "/v1/tasks/{TASK_A}", null],
  ["PATCH", "/v1/tasks/{TASK_A}", { title: "renamed", status: "done" }], ["DELETE", "/v1/tasks/{TASK_A}", null], ["GET", "/v1/tasks/{TASK_B}", null], ["PATCH", "/v1/tasks/{TASK_B}", { title: "stolen" }],
  ["GET", "/v1/projects", null], ["POST", "/v1/projects", { name: "P" }], ["GET", "/v1/pages", null], ["GET", "/v1/areas", null], ["GET", "/v1/contexts", null],
  ["GET", "/v1/people", null], ["GET", "/v1/sections", null], ["GET", "/v1/search?q=CANARY", null], ["GET", "/v1/search?q=milk&limit=5", null],
  ["PUT", "/v1/attachments/a1.txt", "hello"], ["GET", "/v1/attachments/a1.txt", null], ["GET", "/v1/attachments/{ATT_B}", null], ["DELETE", "/v1/attachments/a1.txt", null],
  ["POST", "/v1/capture", { text: "Captured thing", notes: "n" }], ["GET", "/v1/capture-tokens", null], ["POST", "/v1/capture-tokens", { label: "fz" }],
  ["GET", "/v1/mcp-url", null], ["GET", "/v1/calendar-feed", null],
  ["GET", "/v1/publish", null], ["POST", "/v1/publish", { kind: "page", ref: "tA1", title: "Pub", doc: { md: "# hi\n\n<script>x</script>" } }], ["DELETE", "/v1/publish/{PUBID}", null], ["GET", "/p/{PUB}", null], ["POST", "/p/{PUB}", { a: 1 }],
  ["GET", "/v1/models", null], ["GET", "/v1/models/manifest.json", null], ["GET", "/v1/models/ggml-tiny.en.bin", null], ["GET", "/v1/models/%2e%2e%2fsecret.txt", null], ["GET", "/v1/devices", null], ["POST", "/v1/devices", { name: "x" }],
  ["POST", "/v1/devices/pair-request", { step: "start", pubN: "AAAA", commit: "BBBB" }], ["GET", "/v1/devices/pair-request/abc", null], ["GET", "/v1/recovery", null], ["PUT", "/v1/recovery", { box: "x" }],
  ["POST", "/v1/delta", { v: 1, node: "fz1", have: {} }], ["POST", "/v1/delta", { v: 1, node: "fz1", entries: [{ id: "0mwm0nk740000fz1", node: "fz1", seq: 1, at: 1795000000000, ops: [{ coll: "tasks", id: "fzt", kind: "rec", b: "", h: "hea3c3428f67e9fda3f0d9ea772c2c065", rec: { id: "fzt", title: "x" } }] }] }], ["GET", "/v1/api-tokens", null], ["POST", "/v1/api-tokens", { label: "t", scopes: ["read"] }], ["POST", "/v1/pages", {}],
  ["GET", "/v1/spaces", null], ["POST", "/v1/spaces", { name: "S2", node: "own9", memberName: "O" }], ["GET", "/v1/spaces/{SPACE}", null], ["POST", "/v1/join", { invite: "x" }],
  ["PROPFIND", "/dav/", "<?xml version=\"1.0\"?><propfind xmlns=\"DAV:\"><prop><current-user-principal/></prop></propfind>"], ["PROPFIND", "/dav/calendars/", null],
  ["REPORT", "/dav/calendars/inbox/", "<?xml version=\"1.0\"?><c:calendar-query xmlns:c=\"urn:ietf:params:xml:ns:caldav\"/>"],
  ["PUT", "/dav/calendars/inbox/x1.ics", "BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:x1\r\nSUMMARY:dav task\r\nEND:VTODO\r\nEND:VCALENDAR\r\n"], ["GET", "/dav/calendars/inbox/x1.ics", null], ["DELETE", "/dav/calendars/inbox/x1.ics", null],
  ["POST", "/mcp/{MCP}", { jsonrpc: "2.0", id: 1, method: "tools/list" }], ["POST", "/mcp/{MCP}", { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "trellis_search", arguments: { query: "CANARY" } } }],
  ["POST", "/mcp/{MCP}", { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "trellis_capture", arguments: { text: "from mcp" } } }], ["POST", "/mcp/{MCP}", { jsonrpc: "2.0", id: 4, method: "initialize", params: {} }],
  ["GET", "/calendar/{CAL}.ics", null], ["GET", "/health", null], ["GET", "/v1/health", null], ["OPTIONS", "/dav/", null], ["GET", "/.well-known/caldav", null],
];
const SKIP = /^\/v1\/(integrations|oauth|push|hooks|plugins|link-preview|unsplash|webdav|fetch-ics|live|events|signal|presence|convert)(\/|$|\?)|^\/(push|hooks|slack)\//;
const AUTHS = ["A", "A", "A", "none", "bad", "capture", "basicA", "basicB", "B"];
const METHODS = ["GET", "PUT", "POST", "PATCH", "DELETE", "PROPFIND", "REPORT", "OPTIONS", "HEAD", "MKCALENDAR", "PROPPATCH"];
const SEGS = ["..", "%2e%2e", "%2E%2E%2F", "..%2f..%2f", "%00", "%", "%zz", "x".repeat(5000), "ü", "%F0%9F%92%A9", "__proto__", "constructor", "{TASK_B}", "{ATT_B}", ".", "", "a;b", "a\\b", "CON", "tB1canary"];

/** The corpus: every route of the table with token A. */
const corpus = () => ROUTES.map(([method, p, body], route) => ({ route, method, path: p, auth: p.startsWith("/mcp/") || p.startsWith("/calendar/") || p.startsWith("/p/") ? "none" : p.startsWith("/dav") ? "basicA" : "A", ctype: typeof body === "string" ? "text/plain" : body ? "application/json" : null, body, headers: {} }));

module.exports = {
  mode: "main",
  ci: 250,
  timeoutMs: 8000,
  corpus,
  generate(rng, c, M, iter) {
    if (iter < c.length) return c[iter];
    const x = M.clone(c[rng.int(c.length)]);
    const n = 1 + rng.int(3);
    for (let i = 0; i < n; i++) {
      const what = rng.int(7);
      if (what === 0) x.method = rng.pick(METHODS);
      else if (what === 1) x.auth = rng.pick(AUTHS);
      else if (what === 2) { const segs = x.path.split("/"); const k = 1 + rng.int(Math.max(1, segs.length - 1)); segs.splice(k, rng.chance(0.5) ? 1 : 0, rng.pick(SEGS)); x.path = segs.join("/"); }
      else if (what === 3) x.path = M.mutateText(rng, x.path, ROUTES.map(r => r[1])).replace(/[\s#]/g, "").slice(0, 9000) || "/";
      else if (what === 4) x.body = x.body && typeof x.body === "object" ? M.mutateValue(rng, x.body, []) : typeof x.body === "string" ? M.mutateText(rng, x.body, []) : M.nastyValue(rng);
      else if (what === 5) x.ctype = rng.pick(["application/json", "text/plain", "multipart/form-data; boundary=zz", "multipart/form-data", "text/calendar", "application/xml", "application/octet-stream", "", null]);
      else x.headers = Object.assign(x.headers || {}, rng.pick([{ "If-Match": "\"x\"" }, { "If-None-Match": "*" }, { "X-Trellis-Device": "d".repeat(500) }, { Range: "bytes=0-1,5-" }, { Origin: "https://evil.example" }, { Depth: "infinity" }, { "X-Pair-Secret": "00" }, { "Accept-Encoding": "gzip" }]));
    }
    if (rng.chance(0.03)) x.body = "x".repeat(rng.chance(0.5) ? 2e6 : 9e5); // past the body limits
    if (!x.path.startsWith("/")) x.path = "/" + x.path;
    return x;
  },
  async setup() {
    const { loadConfig } = require(path.join(SERVER, "src", "config"));
    const { createApp } = require(path.join(SERVER, "src", "app"));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-fuzz-server-"));
    fs.mkdirSync(path.join(dataDir, "models")); fs.writeFileSync(path.join(dataDir, "models", "ggml-tiny.en.bin"), Buffer.alloc(1024, 1)); fs.writeFileSync(path.join(dataDir, "secret.txt"), "SECRET-FILE");
    const config = loadConfig({ TRELLIS_SYNC_TOKENS: `${TOKEN_A},${TOKEN_B}`, TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAILURE_MAX: "0" });
    const errors = [];
    const logger = { error: (msg, o) => errors.push(msg + " " + JSON.stringify(o || {}).slice(0, 1500)), warn() {}, info() {}, debug() {}, child() { return logger; } };
    const app = createApp(config, { logger });
    await new Promise(r => app.server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    S = { app, base, dataDir, errors, secrets: {} };
    const call = (m, p, o) => request(m, p, o);
    const now = Date.now();
    // token B's canary library
    const b = await call("PUT", "/v1/data", { auth: "B", body: { format: "trellis-sync", version: 1, deviceId: "devB", savedAt: now, tasks: { tB1canary: { id: "tB1canary", title: CANARY + " task", notes: CANARY, updatedAt: now, createdAt: now } }, projects: { pB1: { id: "pB1", name: CANARY + " project", updatedAt: now } }, pages: { gB1: { id: "gB1", title: CANARY + " page", body: CANARY, updatedAt: now } }, settings: {}, tombstones: {} } });
    if (b.status !== 200) throw new Error("fuzz server setup: B's library " + b.status + " " + b.text);
    await call("PUT", "/v1/attachments/canary-b.txt", { auth: "B", body: CANARY + " attachment", ctype: "text/plain" });
    const a = await call("PUT", "/v1/data", { auth: "A", body: { format: "trellis-sync", version: 1, deviceId: "devA", savedAt: now, tasks: { tA1: { id: "tA1", title: "alpha task", updatedAt: now, createdAt: now } }, projects: {}, pages: {}, settings: {}, tombstones: {} } });
    if (a.status !== 200) throw new Error("fuzz server setup: A's library " + a.status);
    const mcp = await call("POST", "/v1/mcp-url", { auth: "A" }), cal = await call("POST", "/v1/calendar-feed", { auth: "A" }), cap = await call("POST", "/v1/capture-tokens", { auth: "A", body: { label: "fz" } });
    const sp = await call("POST", "/v1/spaces", { auth: "A", body: { name: "Team", node: "own1", memberName: "Olive" } });
    const pub = await call("POST", "/v1/publish", { auth: "A", body: { kind: "page", ref: "tA1", title: "Pub", doc: { md: "# hi" } } });
    if (pub.status !== 201 && pub.status !== 200) throw new Error("fuzz server setup: publish " + pub.status + " " + pub.text);
    S.secrets = {
      MCP: mcp.json && mcp.json.mcp ? mcp.json.mcp.path.split("/").pop() : "x".repeat(20), CAL: cal.json && cal.json.calendar ? cal.json.calendar.path.split("/").pop().replace(/\.ics$/, "") : "x".repeat(20),
      CAPTURE: cap.json && cap.json.token || "tcap_none", SPACE: sp.json && sp.json.spaceId || "nospace", PUB: pub.json && pub.json.path ? pub.json.path.replace(/^\/p\//, "") : "nopub", PUBID: pub.json && pub.json.id || "nopub",
      TASK_A: "tA1", TASK_B: "tB1canary", ATT_B: "canary-b.txt",
    };
    S.digest = async () => { const x = await call("GET", "/v1/data", { auth: "A" }), y = await call("GET", "/v1/data", { auth: "B" }); return hash(x.text) + hash(y.text); };
    S.base0 = await S.digest();
    errors.length = 0;
  },
  async teardown() {
    if (!S) return;
    await new Promise(r => S.app.server.close(r));
    fs.rmSync(S.dataDir, { recursive: true, force: true });
    S = null;
  },
  allowed: () => false,
  async run(x) {
    if (!x || typeof x.path !== "string" || SKIP.test(x.path.replace(/\{[A-Z_]+\}/g, "x"))) return;
    const secretInPath = /\{(MCP|CAL|PUB|PUBID|SPACE)\}/.test(x.path);
    const p = x.path.replace(/\{([A-Z_]+)\}/g, (m, k) => (S.secrets[k] !== undefined ? S.secrets[k] : m));
    if (SKIP.test(p)) return;
    const before = x.auth === "none" || x.auth === "bad" ? await S.digest() : null;
    S.errors.length = 0;
    const r = await request(x.method, p, { auth: x.auth, body: x.body, ctype: x.ctype, headers: x.headers });
    if (r.status >= 500) throw new PropertyError(`${r.status} on ${x.method} ${p.slice(0, 80)}: ${(S.errors[0] || r.text).slice(0, 600)}`);
    assert(!/\bat [\w.<>]+ \(|\/(src|lib|vendor)\/[\w-]+\.js:\d+/.test(r.text), `a stack trace or file path in the answer to ${x.method} ${p.slice(0, 80)}`);
    assert(!r.text.includes("SECRET-FILE"), `a file outside the models folder was served: ${x.method} ${p.slice(0, 80)}`);
    if (x.auth !== "B" && x.auth !== "basicB") assert(!r.text.includes(CANARY) && !String(r.headers.get("location") || "").includes("tB1canary"), `token B's library leaked to ${x.auth} on ${x.method} ${p.slice(0, 80)}: ${r.text.slice(0, 200)}`);
    if (before !== null && !secretInPath) assert((await S.digest()) === before, `a request without credentials changed a library: ${x.method} ${p.slice(0, 80)} → ${r.status}`);
  },
};

/** sha-256 hex of a text. */
const hash = t => crypto.createHash("sha256").update(t || "").digest("hex").slice(0, 16);
/** One request to the server under test → {status, text, headers}. auth: A, B, none, bad, capture (A's capture token),
 * basicA / basicB (CalDAV style). A request that does not answer within 6 s throws (the runner reports a hang). */
async function request(method, p, { auth = "A", body, ctype, headers = {} } = {}) {
  const h = {};
  if (auth === "A") h.Authorization = "Bearer " + TOKEN_A; else if (auth === "B") h.Authorization = "Bearer " + TOKEN_B;
  else if (auth === "bad") h.Authorization = "Bearer token-wrong-0000000000000000";
  else if (auth === "capture") h.Authorization = "Bearer " + (S.secrets.CAPTURE || "tcap_x");
  else if (auth === "basicA" || auth === "basicB") h.Authorization = "Basic " + Buffer.from("u:" + (auth === "basicA" ? TOKEN_A : TOKEN_B)).toString("base64");
  for (const [k, v] of Object.entries(headers || {})) { try { if (typeof v === "string" && /^[\x20-\x7e]*$/.test(v)) h[k] = v; } catch (e) { /* a header fetch refuses */ } }
  let payload;
  if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
    payload = typeof body === "string" ? body : body instanceof Uint8Array ? body : JSON.stringify(body);
    if (ctype) h["Content-Type"] = ctype; else if (typeof body !== "string") h["Content-Type"] = "application/json";
  }
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 6000);
  try {
    const res = await fetch(S.base + p, { method, headers: h, body: payload, signal: ac.signal, redirect: "manual" });
    const text = method === "HEAD" ? "" : await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, text, json, headers: res.headers };
  } catch (e) {
    if (e && e.name === "AbortError") throw new PropertyError(`no answer within 6 s: ${method} ${p.slice(0, 80)}`);
    if (e && /fetch failed|Invalid URL|not a valid HTTP method|Header|ByteString|method/i.test(String(e.message) + String(e.cause && e.cause.message))) {
      if (/ECONNRESET|socket|other side closed|ECONNREFUSED/i.test(String(e.cause && (e.cause.code || e.cause.message)))) throw new PropertyError(`the connection dropped: ${method} ${p.slice(0, 80)}: ${e.cause && (e.cause.code || e.cause.message)}`);
      return { status: 0, text: "", json: null, headers: new Headers() }; // a request fetch itself refuses to send
    }
    throw e;
  } finally { clearTimeout(timer); }
}
