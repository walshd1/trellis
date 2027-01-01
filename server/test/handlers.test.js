"use strict";
/**
 * The /v1 handler families in src/handlers/ (clean code audit SRV-02 step 4, served through the handler registry since
 * SRV-01): each family names the gate entries it serves (handlers: {entry id: fn}); every name is an authenticated /v1
 * entry and no entry has two families. A request that no entry of a family declares reaches no handler, and what a handler still
 * refuses by itself (HEAD, an unknown name) is refused without touching the library. The routes themselves are covered through HTTP by rest.test.js, recovery-signin.test.js, mcp-keys.test.js,
 * route-handlers.test.js and the rest of the suite. Ids: HND-01 to HND-03.
 */
const test = require("node:test");
const assert = require("node:assert");
const I = require("../src/inbound");
const { buildRoutes, MESSAGES } = require("../src/inbound-routes");
const { createHandlerRegistry } = require("../src/route-handlers");
const { createRecords } = require("../src/handlers/records");
const { createSecrets } = require("../src/handlers/secrets");
const { createAttachments } = require("../src/handlers/attachments");

/** Dependencies that fail the test when touched: a family must not read or write anything for a route it does not serve. */
const untouchable = name => new Proxy({}, { get: (_, k) => { if (k === "then") return undefined; throw new Error(`${name}.${String(k)} touched`); } });
const ctx = (seg, M = "GET") => ({ url: new URL("http://x/v1/" + seg.join("/")), seg, M, ns: "n", q: {}, auth: { kind: "full", projects: [] }, lim: null });
const records = () => createRecords({ config: untouchable("config"), service: untouchable("service") });
const secrets = (over = {}) => createSecrets(Object.assign({ config: untouchable("config"), store: untouchable("store"), devices: untouchable("devices"), eventStream: untouchable("eventStream"), nsSet: untouchable("nsSet"), clock: () => { throw new Error("clock touched"); }, publicBase: () => { throw new Error("publicBase touched"); }, API_SCOPES: [] }, over));

const RECORDS = ["tasks", "import", "projects", "pages", "areas", "sections"];
const REGISTRY = ["contexts", "people", "search"];
const SECRETS = ["api-tokens", "recovery", "capture-tokens", "calendar-feed", "mcp-url", "broker-url", "email-in", "mcp-keys"];

test("HND-01 every entry a family names is an authenticated /v1 gate entry, and no entry has two families", () => {
  const table = I.createGate({ routes: buildRoutes({ maxJsonBody: 1024 }), messages: MESSAGES, config: { maxJsonBody: 1024 } }).table;
  const r = createHandlerRegistry(table);
  const ids = [...Object.keys(records().handlers), ...Object.keys(secrets().handlers)];
  for (const [id, fn] of [...Object.entries(records().handlers), ...Object.entries(secrets().handlers)]) r.add(id, fn); // throws on an unknown or doubled id
  assert.strictEqual(new Set(ids).size, ids.length);
  // each family serves every authenticated entry under its own first segments
  const fam = id => table.find(e => e.id === id).parts[1];
  for (const e of table.filter(e => e.authed)) {
    const f = e.parts[1];
    if ([...RECORDS, ...REGISTRY, ...SECRETS].includes(f) || (e.params && e.params.secretUrl)) assert.ok(r.ids().includes(e.id), "served: " + e.id);
  }
  for (const id of ids) assert.ok([...RECORDS, ...REGISTRY, ...SECRETS, ":secretUrl"].includes(fam(id)), "no foreign entry: " + id);
});

/** [family, its handlers] with dependencies that must stay untouched, and every gate entry they serve. */
const FAMILIES = () => [records().handlers, secrets({ clock: () => new Date(), publicBase: () => "http://x" }).handlers];
const gateTable = () => I.createGate({ routes: buildRoutes({ maxJsonBody: 1024 }), messages: MESSAGES, config: { maxJsonBody: 1024 } }).table;
/** A path of an entry, as segments below /v1. */
const pathOf = (e, secretUrl = "mcp-url") => e.parts.slice(1).map(p => (p === ":secretUrl" ? secretUrl : p === ":act" ? "complete" : p[0] === ":" ? "a".repeat(22) : p));

test("HND-02 a request no entry of a family declares reaches no handler, and a HEAD the family does not answer is refused without touching the library", async () => {
  const table = gateTable();
  for (const family of FAMILIES()) for (const [id, fn] of Object.entries(family)) {
    const e = table.find(x => x.id === id), seg = pathOf(e);
    for (const M of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]) {
      const hit = I.matchRoute(table, M, ["v1", ...seg]), entry = hit && hit.entry;
      if (entry !== e) assert.ok(!e.methods.has(M), `${M} ${id}: another entry answers a method of this one`);
      if (entry) assert.ok(Object.hasOwn(family, entry.id), `${M} /${seg.join("/")}: ${entry.id} has no handler in this family`);
    }
    for (const extra of [["x"], ["a", "b", "c"]]) { const hit = I.matchRoute(table, "PUT", ["v1", ...seg, ...extra]); assert.ok(!hit || !hit.entry, id + ": a longer path"); }
    assert.strictEqual(typeof fn, "function");
  }
  // a GET entry also takes HEAD: who refuses it, and how
  const refusals = { "GET /v1/tasks": 404, "GET /v1/projects": 404, "GET POST /v1/api-tokens": 404, "GET POST /v1/capture-tokens": 404, "GET POST /v1/mcp-keys": 404, "GET PUT DELETE /v1/recovery": 405, "GET POST DELETE /v1/:secretUrl": 405 };
  const all = Object.assign({}, ...FAMILIES());
  for (const [id, status] of Object.entries(refusals)) await assert.rejects(async () => all[id]({}, {}, ctx(pathOf(table.find(e => e.id === id)), "HEAD")), e => e.status === status && e.message === (status === 404 ? "not found" : "method not allowed"), id);
  // the names of a secret address and of a task's actions are looked up again in the handler
  await assert.rejects(async () => all["GET POST DELETE /v1/:secretUrl"]({}, {}, ctx(["nope"])), e => e.status === 404 && e.message === "not found");
  for (const act of ["nope", "constructor"]) await assert.rejects(async () => all["POST /v1/tasks/:id/:act"]({}, {}, ctx(["tasks", "a", act], "POST")), e => e.status === 404 && e.message === "not found");
});

test("HND-03 a request of the family reaches its code (it touches its dependencies)", async () => {
  const table = gateTable();
  for (const family of FAMILIES()) for (const [id, fn] of Object.entries(family)) {
    const e = table.find(x => x.id === id);
    for (const secretUrl of e.params && e.params.secretUrl ? ["calendar-feed", "mcp-url", "broker-url", "email-in"] : [""]) for (const M of [...e.methods].filter(m => m !== "HEAD" && m !== "OPTIONS")) await assert.rejects(async () => fn({ headers: {} }, {}, ctx(pathOf(e, secretUrl), M)), /touched|not iterable|readable|on is not a function/, `${M} ${id}`);
  }
  assert.strictEqual(typeof createAttachments({ config: {}, store: {}, service: {}, quota: {}, corsHeaders: () => ({}) }).attachments, "function");
});
