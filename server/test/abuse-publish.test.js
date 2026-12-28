"use strict";
/* Publishing and webhook creation behind the hosted-service abuse controls (src/app.js abuseGate → src/edge-abuse.js, the
 * check sign-ups pass; src/push-hooks.js setAbuseGate). Local servers only.
 *   PAP-01 with TRELLIS_SYNC_ABUSE=1, new published items past the per-address limit get 429 rate_ip with Retry-After;
 *          editing an existing item is not a new one and is not counted
 *   PAP-02 new outgoing and incoming webhooks count against the webhook limit; changing an existing webhook does not
 *   PAP-03 a banned library can neither publish nor create a webhook (403 banned)
 *   PAP-04 with the abuse controls off nothing is checked
 * Run: cd server && node --test test/abuse-publish.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

const page = n => ({ kind: "page", ref: "p" + n, title: "Page " + n, doc: { md: "# Page " + n } });
const ON = { TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ABUSE: "1", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" };

test("PAP-01 publishing passes the abuse check (per-address limit, Retry-After)", async () => {
  const h = await startApp(Object.assign({ TRELLIS_SYNC_ABUSE_LIMITS: "publish:2/10/3600" }, ON));
  try {
    const a = await h.api("POST", "/v1/publish", { body: page(1) }); assert.equal(a.status, 201, a.text);
    assert.equal((await h.api("POST", "/v1/publish", { body: page(2) })).status, 201);
    const r = await h.api("POST", "/v1/publish", { body: page(3) });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "rate_ip"); assert.ok(Number(r.headers.get("retry-after")) > 0);
    const list = await h.api("GET", "/v1/publish"); assert.equal(list.json.items.length, 2, "the refused item was not made");
    const ed = await h.api("PUT", "/v1/publish/" + a.json.id, { body: Object.assign(page(1), { title: "Edited" }) });
    assert.equal(ed.status, 200, "editing an existing item is not a new one: " + ed.text);
  } finally { await h.close(); }
});

test("PAP-02 creating webhooks (outgoing and incoming) passes the abuse check; changes to existing ones do not count", async () => {
  const h = await startApp(Object.assign({ TRELLIS_SYNC_ABUSE_LIMITS: "webhook:2/10/3600" }, ON));
  try {
    const o = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: "http://127.0.0.1:9/hook-a" }] } });
    assert.equal(o.status, 200, o.text);
    const id = o.json.outgoing ? o.json.outgoing[0].id : (await h.api("GET", "/v1/hooks")).json.outgoing[0].id;
    for (let i = 0; i < 3; i++) assert.equal((await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ id, label: "edit " + i }] } })).status, 200, "an existing webhook's change is not counted");
    assert.equal((await h.api("POST", "/v1/hooks/incoming", { body: { label: "in" } })).status, 201);
    const r = await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ id }, { url: "http://127.0.0.1:9/hook-b" }] } });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "rate_ip"); assert.ok(Number(r.headers.get("retry-after")) > 0);
    assert.equal((await h.api("GET", "/v1/hooks")).json.outgoing.length, 1, "the refused webhook was not added");
    const r2 = await h.api("POST", "/v1/hooks/incoming", { body: { label: "in 2" } });
    assert.equal(r2.status, 429, r2.text);
  } finally { await h.close(); }
});

test("PAP-03 a banned library can neither publish nor create a webhook", async () => {
  const h = await startApp(ON);
  try {
    assert.equal((await h.api("POST", "/v1/publish", { body: page(1) })).status, 201);
    const ns = require("node:crypto").createHash("sha256").update(require("./helpers").TOKEN_A).digest("hex");
    h.app.edge.abuse.ban("ns:" + ns, 60, "test", "test");
    const p = await h.api("POST", "/v1/publish", { body: page(2) });
    assert.equal(p.status, 403, p.text); assert.equal(p.json.code, "banned");
    const w = await h.api("POST", "/v1/hooks/incoming", { body: {} });
    assert.equal(w.status, 403); assert.equal(w.json.code, "banned");
  } finally { await h.close(); }
});

test("PAP-04 with the abuse controls off nothing is checked", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_ABUSE_LIMITS: "publish:1/1/3600", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await h.api("POST", "/v1/publish", { body: page(i) })).status, 201);
  } finally { await h.close(); }
});
