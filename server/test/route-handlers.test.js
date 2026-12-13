"use strict";
/**
 * The /v1 handler registry (src/route-handlers.js; clean code audit SRV-01) and the gate's path parameters
 * (src/inbound.js head keeps them as req.inbound.params). A handler is registered under the id of the gate entry it serves;
 * only an authenticated /v1 entry can have one, and only one; v1 looks it up after every check, so 401, 403 and the gate's
 * refusals still answer first. The routes moved so far answer as before, HEAD included: contexts, people and search here, events, presence and attachments (RH-06, with the blob PUT order), sync, live and spaces (RH-07), devices, connectors, models, workspace and oauth (RH-08),
 * records and secrets in rest.test.js, recovery-signin.test.js, mcp-keys.test.js and the rest of the suite.
 * Ids: RH-01 to RH-08.
 */
const test = require("node:test");
const assert = require("node:assert");
const I = require("../src/inbound");
const { createHandlerRegistry } = require("../src/route-handlers");
const { buildRoutes, MESSAGES } = require("../src/inbound-routes");
const { startApp, startSpaces, TOKEN_A } = require("./helpers");

const table = () => I.createGate({ routes: buildRoutes({ maxJsonBody: 1024 }), messages: MESSAGES, config: { maxJsonBody: 1024 } }).table;

test("RH-01 a handler needs an authenticated /v1 entry, one handler per entry, and a function", () => {
  const r = createHandlerRegistry(table());
  const fn = async () => {};
  r.add("GET /v1/people", fn);
  assert.throws(() => r.add("GET /v1/people", fn), /already registered/);
  assert.throws(() => r.add("GET /v1/no-such-route", fn), /no authenticated \/v1 gate entry/);
  assert.throws(() => r.add("GET /health", fn), /no authenticated \/v1 gate entry/, "a public entry takes no registry handler");
  assert.throws(() => r.add("GET /v1/search", "not a function"), /not a function/);
  assert.deepStrictEqual(r.ids(), ["GET /v1/people"]);
  assert.ok(r.unserved().includes("GET /v1/tasks") && !r.unserved().includes("GET /v1/people"));
  // under(prefix): the authenticated entries at the prefix and below it, not a longer name that only starts with it
  const sp = r.under("/v1/spaces");
  assert.ok(sp.includes("GET POST /v1/spaces") && sp.includes("GET /v1/spaces/:id/audit") && sp.length > 20, sp.join("\n"));
  assert.ok(sp.every(id => / \/v1\/spaces(\/|$)/.test(id)));
  assert.deepStrictEqual(r.under("/v1/space"), []);
  assert.deepStrictEqual(r.under("/health"), [], "public entries are not listed");
});

test("RH-02 lookup is by the gate's own entry object: no entry, an unserved entry or a look-alike of another table get null", () => {
  const t = table(); const r = createHandlerRegistry(t); const fn = async () => {};
  r.add("GET /v1/people", fn);
  const people = t.find(e => e.id === "GET /v1/people");
  assert.strictEqual(r.get(people), fn);
  assert.strictEqual(r.get(null), null);
  assert.strictEqual(r.get(undefined), null);
  assert.strictEqual(r.get(t.find(e => e.id === "GET /v1/tasks")), null);
  assert.strictEqual(r.get(Object.assign({}, people)), null, "a copy with the same id is not the gate's entry");
  assert.throws(() => createHandlerRegistry([{ id: "GET /v1/x", authed: true }, { id: "GET /v1/x", authed: true }]), /share the id/);
});

test("RH-03 the gate keeps the path parameters of the match, frozen", () => {
  const gate = I.createGate({ routes: buildRoutes({ maxJsonBody: 1024 }), messages: MESSAGES, config: { maxJsonBody: 1024 } });
  const req = { method: "DELETE", url: "/v1/contexts/work", headers: { host: "x" }, resume() {} };
  gate.head(req, new URL("http://local/v1/contexts/work"));
  assert.strictEqual(req.inbound.entry.id, "DELETE /v1/contexts/:name");
  assert.deepStrictEqual(req.inbound.params, { name: "work" });
  assert.ok(Object.isFrozen(req.inbound.params));
});

test("RH-04 the app serves the moved families through the registry, and no entry of theirs is left out", async () => {
  const h = await startApp({});
  try {
    const ids = h.app.routes.ids();
    assert.strictEqual(new Set(ids).size, ids.length);
    for (const id of ["DELETE /v1/contexts/:name", "GET /v1/people", "GET /v1/search", "GET POST /v1/contexts", "GET /v1/tasks", "POST /v1/tasks/:id/:act",
      "DELETE /v1/tasks/:id/comments/:cid", "POST /v1/import", "GET /v1/projects/:id", "GET /v1/pages/:id", "GET POST /v1/api-tokens", "GET PUT DELETE /v1/recovery",
      "GET POST /v1/capture-tokens", "GET POST DELETE /v1/:secretUrl", "DELETE /v1/mcp-keys/:id", "GET /v1/events", "GET POST /v1/presence",
      "PUT /v1/attachments/blobs/:hash", "POST DELETE /v1/attachments/orphans", "GET PUT DELETE /v1/attachments/**", "GET PUT /v1/data", "POST /v1/delta", "GET /v1/live", "POST /v1/live", "GET POST /v1/spaces",
      "GET /v1/spaces/:id/audit", "GET POST /v1/devices", "GET POST /v1/setup-key", "GET /v1/models/:file", "GET PATCH /v1/workspace", "GET /v1/oauth/google"]) assert.ok(ids.includes(id), id);
    assert.strictEqual(ids.length, 90, ids.join("\n"));
    for (const tree of ["/v1/spaces", "/v1/devices", "/v1/connectors", "/v1/workspace", "/v1/oauth"]) for (const id of h.app.routes.under(tree)) assert.ok(ids.includes(id), id);
    // not yet through the registry: capture, publishing, integrations, …
    for (const id of h.app.routes.unserved()) assert.ok(!/^\S+(?: \S+)* \/v1\/(tasks|projects|pages|import|contexts|people|search|api-tokens|capture-tokens|recovery|mcp-keys|events|presence|attachments)(\/|$)/.test(id), id);
  } finally { await h.close(); }
});

test("RH-05 the moved routes answer as before, after authentication and the gate", async () => {
  const h = await startApp({});
  try {
    assert.strictEqual((await h.api("GET", "/v1/people", { token: null })).status, 401, "401 before any handler");
    assert.strictEqual((await h.api("GET", "/v1/search?query=x", { token: null })).status, 401);
    // contexts: list, define, delete; a method the entry does not declare is the gate's 405
    assert.deepStrictEqual((await h.api("GET", "/v1/contexts")).json, { contexts: [] });
    assert.strictEqual((await h.api("HEAD", "/v1/contexts")).status, 200);
    const c = await h.api("POST", "/v1/contexts", { body: { name: "work", filter: "+work" } });
    assert.strictEqual(c.status, 201, c.text);
    assert.strictEqual((await h.api("GET", "/v1/contexts")).json.contexts.length, 1);
    assert.strictEqual((await h.api("DELETE", "/v1/contexts/work")).status, 200);
    assert.strictEqual((await h.api("PUT", "/v1/contexts", { body: {} })).status, 405);
    assert.strictEqual((await h.api("GET", "/v1/contexts/a/b")).status, 404);
    // people: GET and HEAD
    const p = await h.api("GET", "/v1/people");
    assert.strictEqual(p.status, 200); assert.deepStrictEqual(p.json, { people: [], total: 0 });
    assert.strictEqual((await h.api("HEAD", "/v1/people")).status, 200);
    assert.strictEqual((await h.api("POST", "/v1/people", { body: {} })).status, 405);
    // search: GET answers; HEAD was never a search (v1's 404) and still is not
    const s = await h.api("GET", "/v1/search?query=x");
    assert.strictEqual(s.status, 200); assert.strictEqual(s.json.query, "x");
    assert.strictEqual((await h.api("HEAD", "/v1/search?query=x")).status, 404);
    assert.strictEqual((await h.api("GET", "/v1/search?nope=1")).status, 400, "the gate's query allow-list still applies");
  } finally { await h.close(); }
});

test("RH-06 events, presence and attachments answer as before through the registry; a blob PUT keeps its order", async () => {
  const h = await startApp({});
  try {
    assert.strictEqual((await h.api("GET", "/v1/presence", { token: null })).status, 401, "401 before any handler");
    assert.deepStrictEqual((await h.api("GET", "/v1/presence")).json, { presence: [] });
    assert.strictEqual((await h.api("POST", "/v1/events")).status, 405, "the gate's 405 for a method the entry does not declare");
    const oct = { "Content-Type": "application/octet-stream" };
    // a PUT to blobs/<a name that is not a SHA-256> falls under the general attachment entry, and the blob store still
    // answers it first: its 400, not an ordinary file written at blobs/<name>
    const bad = await h.api("PUT", "/v1/attachments/blobs/notahash.txt", { raw: "x", headers: oct });
    assert.strictEqual(bad.status, 400, JSON.stringify(bad.json));
    assert.match(bad.json.error, /SHA-256/);
    assert.strictEqual((await h.api("GET", "/v1/attachments/blobs/notahash.txt")).status, 404, "nothing was stored");
    // an ordinary attachment: write, read back (GET and HEAD), list the orphans, delete
    assert.strictEqual((await h.api("PUT", "/v1/attachments/a/note.txt", { raw: "hello", headers: oct })).status, 201);
    const got = await fetch(h.base + "/v1/attachments/a/note.txt", { headers: { Authorization: "Bearer " + TOKEN_A } });
    assert.strictEqual(got.status, 200); assert.strictEqual(await got.text(), "hello");
    assert.strictEqual((await h.api("HEAD", "/v1/attachments/a/note.txt")).status, 200);
    assert.strictEqual((await h.api("POST", "/v1/attachments/orphans")).status, 200);
    assert.strictEqual((await h.api("DELETE", "/v1/attachments/a/note.txt")).status, 200);
    assert.strictEqual((await h.api("GET", "/v1/attachments/a/note.txt")).status, 404);
  } finally { await h.close(); }
});

test("RH-07 snapshot and delta sync, the live channel and the spaces answer as before through the registry", async () => {
  const h = await startApp({ TRELLIS_SYNC_API_TOKENS: "1" });
  try {
    assert.strictEqual((await h.api("GET", "/v1/data", { token: null })).status, 401, "401 before any handler");
    const put = await h.api("PUT", "/v1/data", { body: { tasks: {}, projects: {} } });
    assert.strictEqual(put.status, 200, JSON.stringify(put.json));
    const get = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN_A } });
    assert.strictEqual(get.status, 200); const etag = get.headers.get("etag"); assert.ok(etag);
    assert.strictEqual((await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN_A, "If-None-Match": etag } })).status, 304);
    assert.strictEqual((await h.api("HEAD", "/v1/data")).status, 200);
    assert.strictEqual((await h.api("GET", "/v1/delta")).status, 405, "the gate's 405");
    const d = await h.api("POST", "/v1/delta", { body: { v: 1, node: "n1", have: {}, entries: [] } });
    assert.ok(d.status === 200 || d.status === 400, d.status + " " + JSON.stringify(d.json));
    // spaces and the live channel are off here: 404, as v1 answered
    assert.strictEqual((await h.api("GET", "/v1/spaces")).status, 404);
    assert.strictEqual((await h.api("GET", "/v1/live")).status, 404);
  } finally { await h.close(); }
  const s = await startSpaces();
  try {
    assert.deepStrictEqual((await s.api("GET", "/v1/spaces")).json.spaces, []);
    const sp = await s.mkSpace("Team");
    const lib = await s.api("GET", "/v1/spaces/" + sp.spaceId + "/audit");
    assert.strictEqual(lib.status, 403, "a library token is told to use the member token"); assert.strictEqual(lib.json.code, "member_token_needed");
    const own = await s.api("GET", "/v1/spaces/" + sp.spaceId + "/audit", { token: sp.token });
    assert.strictEqual(own.status, 200, JSON.stringify(own.json)); assert.ok(Array.isArray(own.json.audit));
  } finally { await s.close(); }
});

test("RH-08 devices, setup keys, connector connections, models, workspace and oauth answer as before through the registry", async () => {
  const h = await startApp({ TRELLIS_SYNC_API_TOKENS: "1" });
  try {
    assert.strictEqual((await h.api("GET", "/v1/devices", { token: null })).status, 401, "401 before any handler");
    for (const [M, p] of [["GET", "/v1/devices"], ["HEAD", "/v1/devices"], ["GET", "/v1/devices/activity"], ["GET", "/v1/devices/settings"], ["GET", "/v1/setup-key"],
      ["GET", "/v1/connectors"], ["GET", "/v1/connectors/connections"], ["GET", "/v1/workspace"], ["GET", "/v1/oauth/google"], ["DELETE", "/v1/devices/untied"]]) {
      const r = await h.api(M, p); assert.strictEqual(r.status, 200, M + " " + p + " " + r.text);
    }
    assert.strictEqual((await h.api("GET", "/v1/models/x.bin")).status, 404, "no models folder: the module's own 404");
    const notify = await h.api("POST", "/v1/workspace/notify/test", { body: {} });
    assert.strictEqual(notify.status, 400, "the workspace module's own refusal: " + notify.text);
    // an API token: devices are refused by the scope check before the registry; workspace and oauth need a full token
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "rw", scopes: ["read", "write"] } })).json;
    for (const p of ["/v1/devices", "/v1/workspace", "/v1/oauth/google"]) assert.strictEqual((await h.api("GET", p, { token: api.token })).status, 403, p);
  } finally { await h.close(); }
});
