"use strict";
/**
 * The /v1 handler families in src/handlers/ (clean code audit SRV-02 step 4): each family answers only its own first
 * segments and passes every other request back to v1 (PASS) without touching the library, so moving a family out of
 * src/app.js keeps which code answers which route. The routes themselves are covered through HTTP by rest.test.js,
 * recovery-signin.test.js, mcp-keys.test.js and the rest of the suite. Ids: HND-01 to HND-03.
 */
const test = require("node:test");
const assert = require("node:assert");
const { createRecords, PASS: RECORDS_PASS } = require("../src/handlers/records");
const { createSecrets, PASS: SECRETS_PASS } = require("../src/handlers/secrets");
const { createAttachments } = require("../src/handlers/attachments");

/** Dependencies that fail the test when touched: a family must not read or write anything for a route it does not own. */
const untouchable = name => new Proxy({}, { get: (_, k) => { if (k === "then") return undefined; throw new Error(`${name}.${String(k)} touched`); } });
const ctx = (seg, M = "GET") => ({ url: new URL("http://x/v1/" + seg.join("/")), seg, M, ns: "n", q: {}, auth: { kind: "full", projects: [] }, lim: null });

const RECORDS = ["tasks", "contexts", "import", "projects", "people", "search", "pages"];
const SECRETS = ["api-tokens", "recovery", "capture-tokens", "calendar-feed", "mcp-url", "broker-url", "email-in", "mcp-keys"];
const OTHERS = ["data", "delta", "live", "spaces", "capture", "attachments", "publish", "integrations", "areas", "sections", "webdav", "link-preview", "convert", "devices", "connectors"];

test("HND-01 records passes every segment it does not own, without touching the library", async () => {
  const r = createRecords({ config: untouchable("config"), service: untouchable("service") });
  for (const s of [...SECRETS, ...OTHERS]) assert.strictEqual(await r.route({}, {}, ctx([s])), RECORDS_PASS, s);
  // its own segments with a shape it does not serve pass too (contexts/a/b, import/x, people/x, search by POST)
  assert.strictEqual(await r.route({}, {}, ctx(["contexts", "a", "b"])), RECORDS_PASS);
  assert.strictEqual(await r.route({}, {}, ctx(["import", "x"])), RECORDS_PASS);
  assert.strictEqual(await r.route({}, {}, ctx(["search"], "POST")), RECORDS_PASS);
});

test("HND-02 secrets passes every segment it does not own, without touching the store", async () => {
  const deps = { config: untouchable("config"), store: untouchable("store"), devices: untouchable("devices"), w10d: untouchable("w10d"), nsSet: untouchable("nsSet"), clock: () => { throw new Error("clock touched"); }, publicBase: () => { throw new Error("publicBase touched"); }, API_SCOPES: [] };
  const s = createSecrets(deps);
  for (const x of [...RECORDS, ...OTHERS]) assert.strictEqual(await s.route({}, {}, ctx([x])), SECRETS_PASS, x);
  assert.strictEqual(await s.route({}, {}, ctx(["recovery", "x"])), SECRETS_PASS);
  assert.strictEqual(await s.route({}, {}, ctx(["mcp-url", "x"])), SECRETS_PASS);
});

test("HND-03 the families own their segments: a request of one reaches its family (it touches its dependencies)", async () => {
  const r = createRecords({ config: untouchable("config"), service: untouchable("service") });
  for (const x of RECORDS) await assert.rejects(r.route({ headers: {} }, {}, ctx([x])), /touched|HttpError|not found|method/, x);
  const s = createSecrets({ config: untouchable("config"), store: untouchable("store"), devices: untouchable("devices"), w10d: untouchable("w10d"), nsSet: untouchable("nsSet"), clock: () => new Date(), publicBase: () => "http://x", API_SCOPES: [] });
  for (const x of SECRETS) await assert.rejects(s.route({ headers: {} }, {}, ctx([x])), /touched/, x);
  assert.strictEqual(typeof createAttachments({ config: {}, store: {}, service: {}, quota: {}, corsHeaders: () => ({}) }).attachments, "function");
});
