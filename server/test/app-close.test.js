"use strict";
/**
 * Shutdown of the app (src/app.js, the closers list): server.close() runs each background part's stop once, in one
 * fixed order (the last registered first: the bus, then IMAP, signalling reads, live streams, event streams), before the
 * server stops listening. Replaces the nine nested rebindings of server.close (clean code audit SRV-03 step 3).
 * Ids: ACL-01, ACL-02.
 */
const test = require("node:test");
const assert = require("node:assert");
const { startApp } = require("./helpers");
const { createBus } = require("../src/bus");

/** Wrap obj[name] so that a call is recorded in calls (under label) and then runs as before. */
function spy(calls, obj, name, label) {
  const orig = obj[name];
  obj[name] = function (...a) { calls.push(label); return orig.apply(this, a); };
}

test("ACL-01 server.close() stops each background part once, last registered first, then stops listening", async () => {
  const h = await startApp({ TRELLIS_SYNC_SPACES: "1" });
  const calls = [];
  const { app } = h;
  spy(calls, app.eventStream, "closeAll", "events");
  if (app.live) spy(calls, app.live, "closeAll", "live");
  if (app.signal) spy(calls, app.signal, "close", "signal");
  spy(calls, app.imap, "stop", "imap");
  spy(calls, app.bus, "stop", "bus");
  const listening = [];
  app.server.on("close", () => listening.push(calls.length));
  await h.close();
  const want = ["bus", "imap", app.signal && "signal", app.live && "live", "events"].filter(Boolean);
  assert.deepStrictEqual(calls, want, "each part once, in the fixed order");
  assert.deepStrictEqual(listening, [want.length], "the server stopped listening after every part had stopped");
});

test("ACL-02 an app given its own bus leaves that bus running (its owner stops it)", async () => {
  const bus = createBus({ kind: "memory" }, { role: "server" });
  const stops = [];
  spy(stops, bus, "stop", "bus");
  const h = await startApp({}, { bus });
  await h.close();
  assert.deepStrictEqual(stops, [], "the given bus was not stopped by server.close()");
  await bus.stop();
});
