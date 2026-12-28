"use strict";
/* The live push stream's hello names the library's latest write (src/event-stream.js), so a device that reconnects knows
   whether it missed a change made while its stream was closed (app/js/sync/live-push.js; app test W10D-06).
   W10H-01  hello.last is null before any write, then {by, at} of a write made while no stream was open; while a stream is
            open, a write that changes nothing (no "changed" event) leaves it as it was. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp, snap, TOKEN_A } = require("./helpers");

/** Open /v1/events and resolve with its hello data; the stream is closed at once. */
function hello(h, device) {
  return new Promise((resolve, reject) => {
    const u = new URL(h.base + "/v1/events?device=" + device);
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Authorization: "Bearer " + TOKEN_A } }, res => {
      let buf = "";
      res.on("data", c => { buf += c; const m = /event: hello\n(?:[^\n]*\n)*?data: (.*)/.exec(buf); if (m) { req.destroy(); resolve(JSON.parse(m[1])); } });
    });
    req.on("error", e => { if (e.code !== "ECONNRESET") reject(e); });
  });
}

test("W10H-01 hello.last: null before any write, then the latest write's device and time, even with no stream open", async () => {
  const h = await startApp();
  try {
    const first = await hello(h, "devB");
    assert.equal(first.last, null);
    assert.equal(typeof first.at, "number");
    const r = await h.api("PUT", "/v1/data", { body: snap("devA") });
    assert.equal(r.status, 200, r.text);
    const next = await hello(h, "devB");
    assert.equal(next.last.by, "devA");
    assert.ok(next.last.at >= first.at, "the write is later than the first stream's hello");
    // a stream stays open; the same snapshot again changes nothing, announces nothing, and is not a missed change
    const held = http.get({ hostname: new URL(h.base).hostname, port: new URL(h.base).port, path: "/v1/events?device=devC", headers: { Authorization: "Bearer " + TOKEN_A } }, res => res.resume());
    held.on("error", () => {});
    try {
      await new Promise(r => setTimeout(r, 300));
      assert.equal((await h.api("PUT", "/v1/data", { body: snap("devA") })).status, 200);
      await new Promise(r => setTimeout(r, 400)); // the 100 ms coalescing and the content check
      assert.deepEqual((await hello(h, "devB")).last, next.last, "a no-op write is not reported");
    } finally { held.destroy(); }
  } finally { await h.close(); }
});
