"use strict";
// End-to-end encrypted sync: the server stores the client's envelope opaquely (no merge) behind an If-Match check.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, snap, task } = require("./helpers");

const envelope = (data = "QUJDRA==", extra = {}) => Object.assign({ format: "trellis-sync-enc", v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdHNhbHRzYWx0c2FsdA==", iv: "aXZpdml2aXZpdml2", data }, extra);

describe("encrypted snapshots", () => {
  let h;
  before(async () => { h = await startApp(); });
  after(() => h.close());

  test("first encrypted upload needs no If-Match and is returned byte-for-byte", async () => {
    const put = await h.api("PUT", "/v1/data", { body: envelope() });
    assert.equal(put.status, 200);
    assert.equal(put.json.stored, "encrypted");
    const etag = put.headers.get("etag");
    const get = await h.api("GET", "/v1/data");
    assert.equal(get.status, 200);
    assert.deepEqual(get.json, envelope());
    assert.equal(get.headers.get("etag"), etag);
  });

  test("replacing encrypted data requires a matching If-Match and never merges", async () => {
    const cur = await h.api("GET", "/v1/data");
    const etag = cur.headers.get("etag");
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("RUZHSA==") })).status, 428);
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("RUZHSA=="), headers: { "If-Match": "*" } })).status, 428);
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("RUZHSA=="), headers: { "If-Match": '"stale"' } })).status, 412);
    const ok = await h.api("PUT", "/v1/data", { body: envelope("RUZHSA=="), headers: { "If-Match": etag } });
    assert.equal(ok.status, 200);
    assert.equal((await h.api("GET", "/v1/data")).json.data, "RUZHSA==");
  });

  test("a plain snapshot can't silently overwrite encrypted data", async () => {
    const plain = snap("dev-a", { t1: task("t1", "Hello") });
    const r = await h.api("PUT", "/v1/data", { body: plain });
    assert.equal(r.status, 409);
    assert.equal(r.json.encrypted, true);
    assert.equal((await h.api("GET", "/v1/data")).json.format, "trellis-sync-enc");
  });

  test("routes that read tasks refuse with 409 while the data is encrypted", async () => {
    assert.equal((await h.api("GET", "/v1/tasks")).status, 409);
    assert.equal((await h.api("GET", "/v1/projects")).status, 409);
    assert.equal((await h.api("GET", "/v1/search?query=x")).status, 409);
    assert.equal((await h.api("POST", "/v1/capture", { body: { text: "Buy milk" } })).status, 409);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { title: "x" } })).status, 409);
  });

  test("a plain snapshot replaces encrypted data only with If-Match (turning encryption off)", async () => {
    const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
    const plain = snap("dev-a", { t1: task("t1", "Hello") });
    const r = await h.api("PUT", "/v1/data", { body: plain, headers: { "If-Match": etag } });
    assert.equal(r.status, 200);
    assert.equal(r.json.stored, "replaced");
    const list = await h.api("GET", "/v1/tasks?all=1");
    assert.equal(list.status, 200);
    assert.equal(list.json.total, 1);
  });

  test("plain to encrypted: If-Match from the plain copy is accepted; malformed envelopes are rejected", async () => {
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("ABC", { iv: 5 }) })).status, 400);
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("ABC", { v: 3 }) })).status, 400); // v2 is the wave-11 envelope (header bound as AEAD data); v3 is unknown
    assert.equal((await h.api("PUT", "/v1/data", { body: envelope("ABC", { tasks: {} }) })).status, 400);
    const etag = (await h.api("GET", "/v1/data")).headers.get("etag");
    const r = await h.api("PUT", "/v1/data", { body: envelope("WFla"), headers: { "If-Match": etag } });
    assert.equal(r.status, 200);
    assert.equal((await h.api("GET", "/v1/data")).json.data, "WFla");
  });
});
