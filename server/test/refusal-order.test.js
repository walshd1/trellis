"use strict";
/**
 * The order of refusals on /v1 (src/request-stages.js and src/v1.js, once src/app.js route and v1; clean code audit SRV-01 / SRV-02, written before the request
 * pipeline is split into stages). Each request fails two checks at once; the answer must be the earlier check's:
 * failed-sign-in throttle → authentication (401) → epoch (409) → per-token limit (429) → capture-only (403) → API token
 * scope (403) → the inbound gate (404 / 400) → the handler. docs/SECURITY-MODEL.md "Inbound gate".
 * Ids: RO-01 to RO-07.
 */
const test = require("node:test");
const assert = require("node:assert");
const { startApp, TOKEN_A } = require("./helpers");

const BAD = "Bearer " + "x".repeat(40);
const junk = { "Content-Type": "application/json" };

test("RO-01 the failed-sign-in throttle answers before authentication: a good token from a throttled client gets 429", async () => {
  const h = await startApp({ TRELLIS_SYNC_AUTH_FAILURE_MAX: "2" });
  try {
    for (let i = 0; i < 2; i++) assert.strictEqual((await h.api("GET", "/v1/tasks", { token: null, headers: { Authorization: BAD } })).status, 401);
    assert.strictEqual((await h.api("GET", "/v1/tasks")).status, 429, "throttled before the token is looked at");
  } finally { await h.close(); }
});

test("RO-02 authentication answers before the epoch check and the gate: no token, a newer epoch, an unknown path, a bad body", async () => {
  const h = await startApp({});
  try {
    const r = await h.api("POST", "/v1/no-such-route", { token: null, headers: Object.assign({ "X-Trellis-Min-Epoch": "999" }, junk), raw: "{not json" });
    assert.strictEqual(r.status, 401, r.text);
  } finally { await h.close(); }
});

test("RO-03 the epoch check answers before the gate: a newer epoch on an unknown path is 409 stale_epoch", async () => {
  const h = await startApp({});
  try {
    const r = await h.api("POST", "/v1/no-such-route", { headers: Object.assign({ "X-Trellis-Min-Epoch": "999" }, junk), raw: "{not json" });
    assert.strictEqual(r.status, 409, r.text);
    assert.strictEqual(r.json.code, "stale_epoch");
  } finally { await h.close(); }
});

test("RO-04 the per-token limit answers before the gate: past it, an unknown path is 429, not 404", async () => {
  const h = await startApp({ TRELLIS_SYNC_TOKEN_RATE_MAX: "1" });
  try {
    assert.strictEqual((await h.api("GET", "/v1/tasks")).status, 200);
    assert.strictEqual((await h.api("GET", "/v1/no-such-route")).status, 429);
  } finally { await h.close(); }
});

test("RO-05 a capture-only token is refused (403) before the scope check and the gate, even on an unknown path", async () => {
  const h = await startApp({});
  try {
    const cap = (await h.api("POST", "/v1/capture-tokens", { body: { label: "ring" } })).json.token;
    const r = await h.api("POST", "/v1/no-such-route", { token: cap, headers: junk, raw: "{not json" });
    assert.strictEqual(r.status, 403, r.text);
    assert.match(r.json.error, /capture-only/);
  } finally { await h.close(); }
});

test("RO-06 an API token's scope is checked (403) before the gate reads the body (400)", async () => {
  const h = await startApp({});
  try {
    const tok = (await h.api("POST", "/v1/api-tokens", { body: { label: "reader", scopes: ["read"] } })).json.token;
    const r = await h.api("POST", "/v1/tasks", { token: tok, headers: junk, raw: "{not json" });
    assert.strictEqual(r.status, 403, r.text);
    assert.match(r.json.error, /write permission/);
  } finally { await h.close(); }
});

test("RO-07 the gate refuses a bad body (400) before the handler runs, and a well-formed write still works", async () => {
  const h = await startApp({});
  try {
    let writes = 0; const orig = h.app.service.mutate; h.app.service.mutate = function (...a) { writes++; return orig.apply(this, a); };
    assert.strictEqual((await h.api("POST", "/v1/tasks", { headers: junk, raw: "{not json" })).status, 400);
    assert.strictEqual(writes, 0, "the handler was not reached");
    assert.strictEqual((await h.api("POST", "/v1/tasks", { body: { title: "fine" } })).status, 201);
    assert.strictEqual(writes, 1);
  } finally { await h.close(); }
});
