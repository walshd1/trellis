"use strict";
/**
 * The /v1 handler families in src/handlers/ (clean code audit SRV-02 step 4, served through the handler registry since
 * SRV-01): each family names the gate entries it serves (handlers: {entry id: fn}); every name is an authenticated /v1
 * entry and no entry has two families. A request a family's handler does not serve gets v1's own 404 without touching the
 * library. The routes themselves are covered through HTTP by rest.test.js, recovery-signin.test.js, mcp-keys.test.js,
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

test("HND-02 a request a family's handler does not serve gets v1's 404, without touching the library", async () => {
  const h = records().handlers["GET /v1/tasks"], s = secrets().handlers["GET POST /v1/api-tokens"];
  for (const seg of [["nope"], ["attachments", "x"], ["spaces"]]) {
    await assert.rejects(h({}, {}, ctx(seg)), e => e.status === 404 && e.message === "not found", seg.join("/"));
    await assert.rejects(s({}, {}, ctx(seg)), e => e.status === 404 && e.message === "not found", seg.join("/"));
  }
  await assert.rejects(s({}, {}, ctx(["recovery", "x"])), e => e.status === 404);
});

test("HND-03 a request of the family reaches its code (it touches its dependencies)", async () => {
  const fam = records().handlers;
  for (const x of RECORDS) { const id = Object.keys(fam).find(k => k.endsWith(" /v1/" + x)); await assert.rejects(fam[id]({ headers: {} }, {}, ctx([x])), /touched|method/, x); }
  const s = secrets({ clock: () => new Date(), publicBase: () => "http://x" }).handlers["GET POST /v1/api-tokens"];
  for (const x of SECRETS) await assert.rejects(s({ headers: {} }, {}, ctx([x])), /touched/, x);
  assert.strictEqual(typeof createAttachments({ config: {}, store: {}, service: {}, quota: {}, corsHeaders: () => ({}) }).attachments, "function");
});
