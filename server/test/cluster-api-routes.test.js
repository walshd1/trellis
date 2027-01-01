"use strict";
/**
 * The cluster's route tables, one check per route and refusal, in this process (the whole cluster with real processes is
 * test/cluster.test.js, test/cluster-routes.test.js and test/cluster-ops.test.js):
 *   CAR-01 the control node's API (src/cluster/control-api.js): the node token first, every route's answer, refusals, 404s
 *   CAR-02 a control node that does not lead answers 503 not_leader to every /cluster/ path, known or not
 *   CAR-03 a node's internal API (src/cluster/node.js): the node token first, every read, the move steps and their refusals
 *   CAR-04 where the routing proxy sends a request (src/cluster/proxy.js): two fake nodes say which one was asked
 *   CAR-05 the sub-commands of `trellis-sync-server cluster` (src/cluster/cli.js): the call each makes, usage errors
 * Run: cd server && node --test test/cluster-api-routes.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { startApp, TOKEN_A, TOKEN_B } = require("./helpers");

const TOKEN = "node-token-" + "y".repeat(32);
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), "car-" + p + "-"));
const MOVE = "mv_" + "a".repeat(12);

/** One request → {status, json, headers}; the node token unless auth says otherwise (null: none). */
async function call(base, method, p, { body, auth = "Bearer " + TOKEN, headers = {} } = {}) {
  const h = Object.assign({}, auth ? { authorization: auth } : {}, body === undefined ? {} : { "content-type": "application/json" }, headers);
  const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, json, text, headers: r.headers };
}
/** A small HTTP server; answer(req, body) → {status, json}. Every request but /ready and /health is kept in calls. */
async function fakeServer(t, answer) {
  const calls = [];
  const s = http.createServer((req, res) => {
    let b = ""; req.on("data", c => { b += c; });
    req.on("end", () => {
      const ping = req.url === "/ready" || req.url === "/health";
      if (!ping) calls.push({ method: req.method, url: req.url, body: b, headers: req.headers });
      const a = (!ping && answer(req, b)) || { status: 200, json: {} };
      res.writeHead(a.status, Object.assign({ "content-type": "application/json" }, a.headers)); res.end(JSON.stringify(a.json));
    });
  });
  await new Promise(r => s.listen(0, "127.0.0.1", r));
  t.after(() => new Promise(r => { s.close(r); s.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${s.address().port}`, calls };
}
async function until(f) { for (let i = 0; i < 400; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 25)); } throw new Error("timed out"); }

async function startControl(t) {
  const { createControl, controlConfig } = require("../src/cluster/control");
  const c = createControl({ cfg: controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: tmp("ctl"), TRELLIS_CONTROL_PORT: "0", TRELLIS_CONTROL_HOST: "127.0.0.1", TRELLIS_CONTROL_REBALANCE_MIN_MS: "0", TRELLIS_CONTROL_MOVE_GAP_MS: "0" }) });
  await c.start(); t.after(() => c.stop(0));
  return Object.assign(c, { base: `http://127.0.0.1:${c.server.address().port}` });
}

test("CAR-01 the control node's API: the node token first, each route, its refusals, 404 for anything else", async t => {
  const NS = "ab".repeat(32);
  const node = await fakeServer(t, req => (req.url.startsWith("/_cluster/libraries") ? { status: 200, json: { libraries: [], more: false } } : null));
  const c = await startControl(t);
  const api = (method, p, body) => call(c.base, method, p, { body });
  for (const p of ["/cluster/map", "/cluster/nope"]) {
    const r = await call(c.base, "GET", p, { auth: null }); assert.deepEqual([r.status, r.json.code], [401, "node_token_required"], p);
  }
  assert.equal((await call(c.base, "GET", "/cluster/map", { auth: "Bearer wrong-" + TOKEN })).status, 403);

  let r = await api("POST", "/cluster/nodes", { id: "n1", url: node.base });
  assert.deepEqual([r.status, r.json.ok, r.json.node.id, r.json.node.weight, r.json.node.state], [200, true, "n1", 1, "active"]);
  r = await api("POST", "/cluster/nodes", { id: "n1", url: node.base }); assert.ok(r.status >= 400 && r.status < 500, "a node twice: " + r.status);
  r = await api("POST", "/cluster/nodes", { id: "n2", url: "http://127.0.0.1:9", weight: 2, dedicated: true, state: "down" });
  assert.deepEqual([r.status, r.json.node.weight, r.json.node.dedicated, r.json.node.state], [200, 2, true, "down"]);
  r = await api("POST", "/cluster/nodes/n2", { weight: 3 }); assert.deepEqual([r.status, r.json.node.weight, r.json.node.url], [200, 3, "http://127.0.0.1:9"]);
  r = await api("POST", "/cluster/nodes/n9", { weight: 3 }); assert.ok(r.status >= 400 && r.status < 500);
  await until(async () => (await api("GET", "/cluster/status")).json.nodes.some(n => n.id === "n1" && n.health && n.health.ready));
  r = await api("POST", "/cluster/place", { ns: NS }); assert.deepEqual([r.status, r.json.node], [200, "n1"]);
  const placed = (await api("GET", "/cluster/map")).json.map.version;
  r = await api("POST", "/cluster/weight", { ns: NS, weight: 5 }); assert.deepEqual([r.status, r.json], [200, { ok: true, version: placed + 1 }]);
  r = await api("POST", "/cluster/weight", { ns: NS, weight: null }); assert.deepEqual([r.status, r.json], [200, { ok: true, version: placed + 2 }]);

  // the map: whole, the operations after a version, a long poll that ends without news, and the whole map for a bad version
  r = await api("GET", "/cluster/map?since=" + placed); assert.equal(r.status, 200); assert.deepEqual([r.json.version, r.json.ops.length], [placed + 2, 2]);
  r = await api("GET", "/cluster/map?since=" + (placed + 2)); assert.deepEqual(r.json, { version: placed + 2, ops: [] });
  r = await api("GET", `/cluster/map?since=${placed + 2}&wait=0.05`); assert.deepEqual(r.json, { version: placed + 2, ops: [] });
  const poll = api("GET", `/cluster/map?since=${placed + 2}&wait=20`);
  await new Promise(x => setTimeout(x, 50)); await api("POST", "/cluster/weight", { ns: NS, weight: 7 });
  r = await poll; assert.deepEqual([r.json.version, r.json.ops.length], [placed + 3, 1], "a change ends the long poll");
  r = await api("GET", "/cluster/map?since=x"); assert.ok(r.json.map && !r.json.ops);
  r = await api("GET", "/cluster/history?n=2"); assert.deepEqual([r.status, r.json.history.length, r.json.history[1].ns], [200, 2, NS.slice(0, 12)]);
  r = await api("GET", "/cluster/mirror"); assert.deepEqual(Object.keys(r.json), ["map", "moves", "admin", "limits"]); assert.equal(r.json.admin, null);

  // moves
  for (const [body, status, code, message] of [
    [{ prefix: "xyz", to: "n1" }, 400, undefined, /1 to 64 hex digits/], [{}, 400, undefined, /1 to 64 hex digits/],
    [{ prefix: "ab", to: "n9" }, 404, undefined, /^no node n9$/], [{ prefix: "cd", to: "n1" }, 404, "no_match", /starts with cd/],
  ]) { r = await api("POST", "/cluster/moves", body); assert.deepEqual([r.status, r.json.code], [status, code], JSON.stringify(body)); assert.match(r.json.error, message); }
  for (let i = 0; i < 2; i++) await api("POST", "/cluster/place", { ns: "ab" + sha("more" + i).slice(2) });
  r = await api("POST", "/cluster/moves", { prefix: "AB", to: "n1", max: 1 }); assert.deepEqual([r.status, r.json.code], [409, "too_many"]);
  r = await api("POST", "/cluster/moves", { prefix: "AB", to: "n1" }); assert.deepEqual([r.status, r.json], [200, { queued: [], matched: 3 }], "already there: nothing to move");
  r = await api("GET", "/cluster/moves"); assert.deepEqual(r.json, { queue: [], done: [] });
  r = await api("POST", `/cluster/moves/${MOVE}/cancel`, {}); assert.deepEqual([r.status, r.json], [404, { error: "no such queued move" }]);
  r = await api("POST", "/cluster/rebalance", {}); assert.equal(r.status, 200);

  // the counters the nodes share, the abuse checks, and a map that is there already
  r = await api("POST", "/cluster/counters", { ops: [] }); assert.ok(r.status < 500, "counters " + r.status);
  r = await api("POST", "/cluster/abuse", {}); assert.ok(r.status < 500, "abuse " + r.status);
  r = await api("POST", "/cluster/init", { node: "n1", url: node.base }); assert.ok(r.status >= 400 && r.status < 500, "init twice " + r.status);
  r = await api("POST", "/cluster/drain", { node: "n9" }); assert.ok(r.status >= 400 && r.status < 500, "drain " + r.status);

  // removing: a node that can't be asked only with force=1; one that holds libraries not at all
  r = await api("DELETE", "/cluster/nodes/n2"); assert.deepEqual([r.status, r.json.code], [409, "node_unreachable"]);
  r = await api("DELETE", "/cluster/nodes/n2?force=1"); assert.deepEqual([r.status, r.json.ok], [200, true]);
  r = await api("DELETE", "/cluster/nodes/n1"); assert.ok(r.status >= 400 && r.status < 500);

  for (const [m, p] of [["GET", "/cluster/nope"], ["GET", "/cluster/nodes"], ["GET", "/cluster/nodes/n1"], ["POST", "/cluster/nodes/Bad_Id"], ["POST", "/cluster/nodes/"], ["DELETE", "/cluster/nodes/n1/x"], ["POST", "/cluster/map"], ["PUT", "/cluster/weight"], ["GET", "/cluster/map/"], ["POST", "/cluster/moves/mv_short/cancel"], ["GET", `/cluster/moves/${MOVE}/cancel`], ["POST", `/cluster/moves/${MOVE}`]]) {
    r = await call(c.base, m, p, m === "GET" ? {} : { body: {} }); assert.deepEqual([r.status, r.json], [404, { error: "not found" }], m + " " + p);
  }
});

test("CAR-02 a control node that does not lead answers not_leader, whatever the path", async t => {
  const { createControl, controlConfig } = require("../src/cluster/control");
  const c = createControl({ cfg: controlConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CONTROL_DATA_DIR: tmp("idle") }) }); // never started: it leads nothing
  await new Promise(r => c.server.listen(0, "127.0.0.1", r)); t.after(() => new Promise(r => { c.server.close(r); c.server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${c.server.address().port}`;
  for (const [m, p] of [["GET", "/cluster/mirror"], ["GET", "/cluster/map"], ["POST", "/cluster/nodes"], ["GET", "/cluster/nope"]]) {
    const r = await call(base, m, p, m === "POST" ? { body: {} } : {});
    assert.deepEqual([r.status, r.json.code, r.headers.get("retry-after")], [503, "not_leader", "2"], p);
  }
});

test("CAR-03 a node's internal API: the node token first, every read, the move steps and their refusals", async t => {
  const keyFile = path.join(tmp("key"), "server-key.json"); require("../src/server-key").init(keyFile);
  const h = await startApp({ TRELLIS_NODE_ID: "n1", TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_SYNC_SERVER_KEY_FILE: keyFile }); t.after(h.close);
  const get = p => call(h.base, "GET", "/_cluster/" + p), post = (p, body = {}) => call(h.base, "POST", "/_cluster/" + p, { body });
  const A = sha(TOKEN_A), B = sha(TOKEN_B);
  assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "One" } })).status, 201);

  for (const p of ["status", "nope"]) assert.deepEqual([(await call(h.base, "GET", "/_cluster/" + p, { auth: null })).status], [404], "without a token nothing shows the API exists");
  assert.equal((await call(h.base, "GET", "/_cluster/status", { auth: "Bearer wrong-" + TOKEN })).status, 403);

  let r = await get("status"); assert.deepEqual([r.status, r.json.node, r.json.role, typeof r.json.ready, r.json.away], [200, "n1", "primary", "boolean", 0]);
  r = await get("lookup?h=zz"); assert.equal(r.status, 400);
  r = await get("lookup?h=" + A); assert.deepEqual(r.json, { kind: "library", ns: A, here: true, away: null });
  r = await get("lookup?h=" + B); assert.deepEqual(r.json, { kind: "library", ns: B, here: false, away: null }, "configured, nothing stored");
  r = await get("lookup?h=" + sha("nobody")); assert.deepEqual(r.json, { kind: null });
  r = await get("index"); const lines = r.text.trim().split("\n").map(l => JSON.parse(l));
  assert.deepEqual([lines[0].node, lines[0].count, lines.at(-1)], ["n1", lines.length - 2, { end: true, count: lines.length - 2 }]);
  const at = `since=${lines[0].seq}&instance=${lines[0].instance}`;
  r = await get("index/changes?" + at); assert.deepEqual([r.status, r.json.node, r.json.changes], [200, "n1", []]);
  r = await get("index/changes?" + at + "&wait=0.05"); assert.deepEqual(r.json.changes, []);
  r = await get("index/changes?since=0&instance=other"); assert.equal(r.json.resync, true);
  r = await get("companions?ns=zz"); assert.deepEqual([r.status, r.json], [400, { error: "ns" }]);
  r = await get("companions?ns=" + A); assert.deepEqual([r.status, r.json.here], [200, true]);
  r = await get("keys"); assert.deepEqual(Object.keys(r.json.keys), ["_w10i.key", "_imap.key", "_publish.key", "_vapid.json"]);
  r = await get("libraries?limit=1"); assert.deepEqual(r.json, { node: "n1", libraries: [{ ns: A, library: true }], more: true });
  r = await get("libraries?after=" + A); assert.deepEqual(r.json, { node: "n1", libraries: [], more: false });
  r = await get("pair/has?id=none"); assert.deepEqual(r.json, { here: false });
  r = await post("pair/export", { code: "12345678" }); assert.deepEqual([r.status, r.json], [404, { error: "no such pairing request" }]);
  r = await post("pair/import", {}); assert.equal(r.status, 409);
  r = await get("move/status?move=" + MOVE); assert.equal(r.status, 404, "no such move here");

  for (const [step, body, status] of [
    ["abort", {}, 400], ["abort", { move: MOVE }, 200], ["cleanup", { ns: ["zz"] }, 200], ["cleanup", {}, 200],
    ["in", {}, 400], ["in", { move: MOVE }, 400], ["final", { move: MOVE, ns: [A] }, 400], ["final", { move: MOVE, ns: [A], seq: -1 }, 400],
    ["release", { move: MOVE, ns: [A], to: "n2" }, 409], ["activate", { move: MOVE, ns: [A], version: 3 }, 200], ["nope", { move: MOVE, ns: [A] }, 404], ["nope", {}, 400], ["toString", { move: MOVE, ns: [A] }, 404],
  ]) { r = await post("move/" + step, body); assert.equal(r.status, status, step + " " + JSON.stringify(body) + " " + r.text); }
  r = await post("move/freeze", { move: MOVE, ns: [A] }); assert.equal(r.status, 200, r.text); assert.ok(Number.isSafeInteger(r.json.seq));
  r = await post("move/abort", { move: MOVE }); assert.equal(r.status, 200);
  assert.equal((await h.api("GET", "/v1/tasks")).status, 200, "the library answers again after the abort");
  for (const [m, p] of [["GET", ""], ["POST", "status"], ["GET", "status/"], ["GET", "move/in"], ["GET", "peer/x"]]) {
    r = await call(h.base, m, "/_cluster/" + p, m === "GET" ? {} : { body: {} }); assert.deepEqual([r.status, r.json], [404, { error: "not found" }], m + " " + p);
  }
});

test("CAR-04 the routing proxy asks the node that holds the library, any node for the rest, and refuses over its limits", async t => {
  const { createProxy, proxyConfig } = require("../src/cluster/proxy");
  const secret = "secret-of-library-two", LIB = "library-token-number-two", ns = sha("somewhere-else"), SPACE = "s".repeat(22), PAIR = "p".repeat(22);
  const node = id => fakeServer(t, req => {
    const u = new URL(req.url, "http://x"), hash = u.searchParams.get("h");
    if (u.pathname === "/_cluster/lookup") return { status: 200, json: id === "n2" && [secret, "tbc_cus_12345678"].some(s => hash === sha(s)) ? { kind: "secret", ns, here: true } : { kind: null } };
    if (u.pathname === "/_cluster/pair/has") return { status: 200, json: { here: id === "n2" && u.searchParams.get("id") === PAIR } };
    if (u.pathname.startsWith("/_cluster/")) return { status: 404, json: {} };
    return { status: 200, json: { from: id } };
  });
  const [n1, n2] = [await node("n1"), await node("n2")];
  const mapFile = path.join(tmp("map"), "map.json");
  const M = require("../src/cluster/map"); const map = M.createMap();
  for (const [id, n] of [["n1", n1], ["n2", n2]]) map.apply({ op: "node.add", node: id, set: { url: n.base, standby: null, weight: 1, dedicated: false, state: "active" } });
  for (const k of [ns, sha(LIB), sha("space:" + SPACE)]) map.apply({ op: "ns.set", ns: k, node: "n2" });
  fs.writeFileSync(mapFile, JSON.stringify(map.toJSON()));
  const p = createProxy({ cfg: proxyConfig({ TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_PROXY_MAP: mapFile, PORT: "0", TRELLIS_PROXY_HOST: "127.0.0.1", TRELLIS_PROXY_INDEX: "lookup", TRELLIS_PROXY_UNKNOWN_MAX: "3", TRELLIS_PROXY_MAX_BODY: "2000000" }) });
  await p.start(); t.after(() => p.stop(0));
  const base = `http://127.0.0.1:${p.server.address().port}`;
  await until(async () => (await call(base, "GET", "/ready")).json.nodesReady === 2);
  const ask = (m, q, o = {}) => call(base, m, q, Object.assign({ auth: null }, o));

  assert.deepEqual([(await ask("GET", "/health")).json.component], ["proxy"]);
  for (const q of ["/_cluster", "/_cluster/status", "/cluster/map", "/v1/replica/changes"]) assert.equal((await ask("GET", q)).status, 404, q);
  assert.deepEqual((await ask("GET", "/admin/")).json, { error: "not found" }, "no control node is configured");

  const any = (await ask("GET", "/index.html")).json.from; // without a credential: picked by the client's address
  const to2 = [
    ["GET", "/v1/data", { auth: "Bearer " + LIB }], ["GET", "/v1/data", { auth: "Bearer " + secret }], ["GET", "/dav/", { auth: "Basic " + Buffer.from("x:" + LIB).toString("base64") }],
    ["GET", "/dav/", { auth: "Basic " + Buffer.from(LIB + ":not-the-password").toString("base64") }],
    ["GET", "/calendar/" + secret + ".ics"], ["POST", "/hooks/in/" + secret, { body: {} }], ["GET", "/p/" + secret], ["POST", "/v1/join", { body: { spaceId: SPACE } }],
    ["GET", "/push/action/" + Buffer.from(JSON.stringify([ns, 1])).toString("base64url") + "." + "s".repeat(20)],
    ["POST", "/billing/stripe/webhook", { body: { data: { object: { customer: "cus_12345678" } } } }], ["GET", "/v1/devices/pair-request/" + PAIR],
  ];
  for (const [m, q, o] of to2) { const r = await ask(m, q, o); assert.deepEqual([r.status, r.json.from], [200, "n2"], m + " " + q); }
  for (const [m, q, o] of [["POST", "/v1/join", { body: {} }], ["POST", "/v1/join", { body: { spaceId: "short" } }], ["GET", "/push/action/" + "A".repeat(24) + "." + "s".repeat(20)], ["POST", "/billing/stripe/webhook", { body: {} }], ["GET", "/p/unknown-page"]]) {
    const r = await ask(m, q, o); assert.deepEqual([r.status, r.json.from], [200, any], m + " " + q);
  }
  // the node is told who asks, never by the client itself; the body arrives whole
  const sent = [...n1.calls, ...n2.calls].find(c => c.url.startsWith("/hooks/in/"));
  assert.deepEqual([sent.headers["x-trellis-node-token"], sent.body], [TOKEN, "{}"]);
  const big = await ask("PUT", "/v1/data", { auth: "Bearer " + LIB, body: { text: "x".repeat(1500000) } });
  assert.equal(big.json.from, "n2"); assert.equal(n2.calls.at(-1).body.length, 1500011, "a long body is streamed");
  assert.equal((await ask("PUT", "/v1/data", { auth: "Bearer " + LIB, body: { text: "x".repeat(2000001) } })).status, 413);
  // secrets no node knows: three, then refused for this client, whatever the kind of address
  for (let i = 0; i < 3; i++) assert.equal((await ask("GET", "/v1/data", { auth: "Bearer unknown-secret-" + i })).json.from, any);
  for (const [q, o] of [["/v1/data", { auth: "Bearer unknown-secret-9" }], ["/mcp/unknown-secret-in-a-path"], ["/v1/devices/pair-request/" + "q".repeat(22)]]) {
    const r = await ask("GET", q, o); assert.equal(r.status, 429, q); assert.ok(Number(r.headers.get("retry-after")) > 0);
  }
  assert.equal((await ask("GET", "/v1/data", { auth: "Bearer " + LIB })).json.from, "n2", "a known library is still served");
});

test("CAR-05 cluster sub-commands: the call each makes, usage errors, refusals", async t => {
  const { main } = require("../src/cluster/cli");
  const c = await fakeServer(t, req => (req.url === "/cluster/status" ? { status: 200, json: { nodes: [{ id: "n1", state: "active", weight: 1, libraries: 2, load: 3, health: { ready: true, member: "primary" } }, { id: "n2", state: "down", weight: 1, libraries: 0, load: 0, health: null }] } } : req.url === "/cluster/moves" && req.method === "GET" ? { status: 409, json: { code: "not_leader" } } : { status: 200, json: { ok: true } }));
  const run = async (...argv) => { const out = [], err = []; const n = c.calls.length; const code = await main(argv, { TRELLIS_PROXY_NODE_TOKEN: TOKEN, TRELLIS_CLUSTER_CONTROL_URL: c.base + "/" }, s => out.push(s), s => err.push(s)); return { code, out: out.join("\n"), err: err.join("\n"), calls: c.calls.slice(n).map(x => [x.method, x.url, x.body ? JSON.parse(x.body) : null]) }; };
  for (const [argv, method, url, body] of [
    [["init", "--node", "n1", "--url", "http://a"], "POST", "/cluster/init", { node: "n1", url: "http://a", standby: null }],
    [["add-node", "n2", "http://b", "--weight", "2", "--dedicated"], "POST", "/cluster/nodes", { id: "n2", url: "http://b", standby: null, weight: 2, dedicated: true }],
    [["add-node", "n2", "http://b", "--standby", "http://c", "--dedicated", "false"], "POST", "/cluster/nodes", { id: "n2", url: "http://b", standby: "http://c", dedicated: false }],
    [["set-node", "n2", "--state", "down", "--weight", "4", "--url", "http://d", "--standby", "none", "--dedicated", "true"], "POST", "/cluster/nodes/n2", { state: "down", weight: 4, url: "http://d", standby: null, dedicated: true }],
    [["set-node", "n2"], "POST", "/cluster/nodes/n2", {}],
    [["remove-node", "n/2"], "DELETE", "/cluster/nodes/n%2F2", null], [["remove-node", "n2", "--force"], "DELETE", "/cluster/nodes/n2?force=1", null],
    [["history"], "GET", "/cluster/history?n=50", null], [["history", "--n", "7"], "GET", "/cluster/history?n=7", null],
    [["move", "ab", "n2"], "POST", "/cluster/moves", { prefix: "ab", to: "n2" }], [["move", "ab", "n2", "--max", "9"], "POST", "/cluster/moves", { prefix: "ab", to: "n2", max: 9 }],
    [["drain", "n2"], "POST", "/cluster/drain", { node: "n2" }], [["rebalance"], "POST", "/cluster/rebalance", { maxMoves: 10 }], [["rebalance", "--max-moves", "3"], "POST", "/cluster/rebalance", { maxMoves: 3 }],
    [["cancel", MOVE], "POST", `/cluster/moves/${MOVE}/cancel`, {}], [["weight", "ab", "none"], "POST", "/cluster/weight", { ns: "ab", weight: null }], [["weight", "ab", "3"], "POST", "/cluster/weight", { ns: "ab", weight: 3 }],
    [["place", "ab"], "POST", "/cluster/place", { ns: "ab" }],
  ]) { const r = await run(...argv); assert.deepEqual([r.code, r.calls], [0, [[method, url, body]]], argv.join(" ")); assert.deepEqual(JSON.parse(r.out), { ok: true }); }
  let r = await run("status"); assert.equal(r.code, 0); assert.match(r.out, /^n1 +active +w=1 libraries=2 load=3 ready=true \(primary\)\nn2 +down +w=1 libraries=0 load=0 ready=\? \n\{/);
  r = await run("moves"); assert.deepEqual([r.code, r.out, r.err], [1, "", "trellis-sync: 409 not_leader"]);
  for (const argv of [["init"], ["init", "--node", "n1"], ["add-node", "n2"], ["set-node"], ["remove-node"], ["move", "ab"], ["drain"], ["cancel"], ["weight", "ab"], ["place"], ["nope"], ["toString"]]) {
    r = await run(...argv); assert.deepEqual([r.code, r.calls, /^usage: /.test(r.err)], [2, [], true], argv.join(" "));
  }
  r = await run(); assert.equal(r.code, 2); r = await run("help"); assert.deepEqual([r.code, /^usage: /.test(r.out)], [0, true]);
  const err = []; assert.equal(await main(["status"], {}, () => {}, s => err.push(s)), 2); assert.match(err[0], /TRELLIS_PROXY_NODE_TOKEN/);
});
