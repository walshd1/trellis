"use strict";
/* Wave 10 (w10d): the SSE push channel with presence and "data changed" nudges, and the large-attachment blob store
   (src/event-stream.js, src/blob-store.js). Run: cd server && node --test test/event-stream-blobs.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startApp, snap, task, TOKEN_A, TOKEN_B } = require("./helpers");

/** Open GET /v1/events and collect parsed events. */
async function stream(base, { token = TOKEN_A, device = null } = {}) {
  const ctl = new AbortController();
  const res = await fetch(base + "/v1/events" + (device ? "?device=" + device : ""), { headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" }, signal: ctl.signal });
  const events = []; const waiters = [];
  const s = { status: res.status, type: res.headers.get("content-type"), events, close: () => ctl.abort() };
  if (res.status !== 200) { await res.text().catch(() => {}); return s; }
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = {}; block.split("\n").forEach(l => { const m = /^(\w+): ?(.*)$/.exec(l); if (m) ev[m[1]] = m[2]; });
          if (ev.event) { events.push({ event: ev.event, data: JSON.parse(ev.data) }); waiters.splice(0).forEach(w => w()); }
        }
      }
    } catch (e) { /* aborted */ }
  })();
  s.waitFor = async (pred, ms = 3000) => {
    const t0 = Date.now();
    for (;;) { const hit = events.find(pred); if (hit) return hit; if (Date.now() - t0 > ms) return null; await new Promise(r => { waiters.push(r); setTimeout(r, 50); }); }
  };
  return s;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

test("W10D-S1 events: hello, a snapshot PUT nudges every stream with the writing device; an unchanged PUT sends nothing", async () => {
  const h = await startApp();
  try {
    const a = await stream(h.base, { device: "devA" }), b = await stream(h.base, { device: "devB" });
    assert.equal(a.status, 200); assert.match(a.type, /text\/event-stream/);
    assert.ok(await a.waitFor(e => e.event === "hello" && e.data.device === "devA"));
    assert.ok(await b.waitFor(e => e.event === "hello"));
    const s1 = snap("devA", { t1: task("t1", "From A") });
    let r = await h.api("PUT", "/v1/data", { body: s1, headers: { "X-Trellis-Device": "devA" } });
    assert.equal(r.status, 200);
    const ch = await b.waitFor(e => e.event === "changed");
    assert.ok(ch, "B was nudged"); assert.equal(ch.data.by, "devA"); assert.equal(ch.data.enc, false);
    assert.ok(await a.waitFor(e => e.event === "changed"), "A gets it too (the app ignores its own device)");
    // the same content again (as a device answering the nudge would upload): no new nudge, so devices don't ping-pong
    const n = b.events.filter(e => e.event === "changed").length;
    r = await h.api("PUT", "/v1/data", { body: Object.assign({}, s1, { deviceId: "devB", savedAt: Date.now() + 5 }), headers: { "X-Trellis-Device": "devB" } });
    assert.equal(r.status, 200); await sleep(400);
    assert.equal(b.events.filter(e => e.event === "changed").length, n, "no-op PUT sends no nudge");
    // a REST edit (server-side change) nudges with by:null
    r = await h.api("POST", "/v1/tasks", { body: { title: "Via REST" } }); assert.equal(r.status, 201);
    const ch2 = await b.waitFor(e => e.event === "changed" && e.data.by === null);
    assert.ok(ch2, "REST change nudges");
    // another namespace hears nothing
    const other = await stream(h.base, { token: TOKEN_B, device: "devZ" }); await other.waitFor(e => e.event === "hello");
    await h.api("POST", "/v1/tasks", { body: { title: "A only" } }); await sleep(400);
    assert.equal(other.events.filter(e => e.event === "changed").length, 0);
    a.close(); b.close(); other.close();
  } finally { await h.close(); }
});

test("W10D-S2 presence: POST reaches the other devices at once, not the sender; GET lists it", async () => {
  const h = await startApp();
  try {
    const a = await stream(h.base, { device: "devA" }), b = await stream(h.base, { device: "devB" });
    await a.waitFor(e => e.event === "hello"); await b.waitFor(e => e.event === "hello");
    const t0 = Date.now();
    const r = await h.api("POST", "/v1/presence", { body: { on: true, taskId: "t1", since: 1234, deviceName: "Laptop" }, headers: { "X-Trellis-Device": "devA" } });
    assert.equal(r.status, 200); assert.equal(r.json.delivered, 1);
    const p = await b.waitFor(e => e.event === "presence");
    assert.ok(p && Date.now() - t0 < 1500, "pushed within 1.5 s");
    assert.deepEqual([p.data.device, p.data.deviceName, p.data.on, p.data.taskId, p.data.since], ["devA", "Laptop", true, "t1", 1234]);
    await sleep(200); assert.equal(a.events.filter(e => e.event === "presence").length, 0, "the sender is skipped");
    const g = await h.api("GET", "/v1/presence"); assert.equal(g.json.presence.length, 1);
    // a device connecting later learns it from hello
    const c = await stream(h.base, { device: "devC" }); const hello = await c.waitFor(e => e.event === "hello");
    assert.equal(hello.data.presence[0].device, "devA");
    assert.equal((await h.api("POST", "/v1/presence", { body: { on: true } })).status, 400, "device id required");
    a.close(); b.close(); c.close();
  } finally { await h.close(); }
});

test("W10D-S3 events auth: no token 401, capture / API tokens refused, server.close() ends open streams", async () => {
  const h = await startApp();
  const r = await fetch(h.base + "/v1/events"); assert.equal(r.status, 401); await r.text();
  const tok = await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read"] } });
  assert.equal(tok.status, 201);
  const s = await stream(h.base, { token: tok.json.token });
  assert.equal(s.status, 403);
  const open = await stream(h.base, { device: "devA" }); await open.waitFor(e => e.event === "hello");
  const t0 = Date.now(); await h.close();
  assert.ok(Date.now() - t0 < 3000, "close did not hang on the open stream");
});

test("W10D-S4 blob store: hash-named upload, dedupe, wrong hash 422, size limit 413, quota 507, download, kept by orphan cleanup", async () => {
  const h = await startApp({ TRELLIS_SYNC_MAX_ATTACHMENT_BYTES: String(1024 * 1024) });
  try {
    const body = crypto.randomBytes(300 * 1024); const hash = crypto.createHash("sha256").update(body).digest("hex");
    const put = (hsh, raw, token) => h.api("PUT", "/v1/attachments/blobs/" + hsh, { raw, token, headers: { "Content-Type": "application/octet-stream" } });
    let r = await put(hash, body); assert.equal(r.status, 201); assert.equal(r.json.dedup, false); assert.equal(r.json.size, body.length);
    r = await put(hash, body); assert.equal(r.status, 200); assert.equal(r.json.dedup, true, "same content is not stored twice");
    const other = crypto.randomBytes(1000);
    r = await put(hash.replace(/^./, c => (c === "0" ? "1" : "0")), other); assert.equal(r.status, 422, "content must match its name");
    r = await put("not-a-hash", other); assert.equal(r.status, 400);
    const big = crypto.randomBytes(1024 * 1024 + 10); r = await put(crypto.createHash("sha256").update(big).digest("hex"), big); assert.equal(r.status, 413);
    h.config.blobQuotaBytes = 400 * 1024; // 300 KB used
    const mid = crypto.randomBytes(200 * 1024); r = await put(crypto.createHash("sha256").update(mid).digest("hex"), mid); assert.equal(r.status, 507, "namespace quota");
    h.config.blobQuotaBytes = null;
    const g = await fetch(h.base + "/v1/attachments/blobs/" + hash, { headers: { Authorization: "Bearer " + TOKEN_A } });
    assert.equal(g.status, 200); const got = Buffer.from(await g.arrayBuffer()); assert.ok(got.equals(body), "downloads the same bytes");
    assert.equal((await fetch(h.base + "/v1/attachments/blobs/" + hash)).status, 401, "needs the token");
    assert.equal((await fetch(h.base + "/v1/attachments/blobs/" + hash, { headers: { Authorization: "Bearer " + TOKEN_B } })).status, 404, "other namespaces can't read it");
    // referenced from a task's attachment → the orphan sweep keeps it
    await h.api("PUT", "/v1/data", { body: snap("devA", { t1: task("t1", "Video", { attachments: [{ id: "a1", name: "clip.mp4", size: body.length, local: "idb", blob: hash }] }) }) });
    const o = await h.api("POST", "/v1/attachments/orphans"); assert.ok(!o.json.orphans.includes("blobs/" + hash));
  } finally { await h.close(); }
});

test("W10D-S5 events cap: TRELLIS_SYNC_EVENTS_MAX bounds open streams per process (503 past it), a closed stream frees its place", async () => {
  const h = await startApp({ TRELLIS_SYNC_EVENTS_MAX: "3" });
  try {
    const open = [await stream(h.base), await stream(h.base, { token: TOKEN_B }), await stream(h.base)];
    for (const s of open) assert.equal(s.status, 200);
    const over = await stream(h.base, { token: TOKEN_B });
    assert.equal(over.status, 503);
    open[0].close(); await sleep(200);
    const again = await stream(h.base, { token: TOKEN_B });
    assert.equal(again.status, 200);
    assert.ok(await again.waitFor(e => e.event === "hello"), "hello on the new stream");
    for (const s of [...open.slice(1), again]) s.close();
  } finally { await h.close(); }
});
