"use strict";
/**
 * Package o-ops: the metrics added for the alert rules (deploy/observability/rules): memory limits and the wall clock
 * (src/metrics.js registerProcessMetrics), live-update stream caps, client clock-skew warnings, and the outgoing webhook
 * queue (deliveries by outcome, queue depth) from src/node-metrics.js on a real app.
 * Ids: OOPS-W01 … OOPS-W06.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const M = require("../src/metrics");
const { createNodeMetrics } = require("../src/node-metrics");
const { startApp, snap, task } = require("./helpers");
const { parseExposition } = require("./exposition-helpers");

/** The value of one sample (labels matched as given), or undefined. */
const val = (p, name, labels = {}) => { const s = p.samples.find(x => x.name === name && Object.entries(labels).every(([k, v]) => x.labels[k] === v)); return s ? s.value : undefined; };
/** Node metrics bound to h.app → a scrape function returning the parsed exposition. */
function bind(h) {
  const nm = createNodeMetrics({ config: h.config, version: "test" });
  nm.bindApp(h.app);
  return { nm, scrape: async () => parseExposition(await nm.registry.metricsText()) };
}
/** A webhook receiver that always answers 500 → {base, hits(), close()}. */
function failingReceiver() {
  let n = 0;
  const server = http.createServer((req, res) => { req.resume(); req.on("end", () => { n++; res.writeHead(500); res.end("down"); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, hits: () => n, close: () => new Promise(c => server.close(c)) })));
}

test("OOPS-W01 memoryLimit: the cgroup limit, 0 when there is none or Node reports 'unlimited'", (t) => {
  const orig = process.constrainedMemory;
  t.after(() => { process.constrainedMemory = orig; });
  process.constrainedMemory = () => 512 * 1024 * 1024; assert.equal(M.memoryLimit(), 512 * 1024 * 1024);
  process.constrainedMemory = () => 2 ** 63; assert.equal(M.memoryLimit(), 0, "an 'unlimited' sentinel is no limit");
  process.constrainedMemory = () => 0; assert.equal(M.memoryLimit(), 0);
  process.constrainedMemory = () => undefined; assert.equal(M.memoryLimit(), 0);
  process.constrainedMemory = () => { throw new Error("no cgroup"); }; assert.equal(M.memoryLimit(), 0);
  process.constrainedMemory = undefined; assert.equal(M.memoryLimit(), 0, "older Node without the function");
});

test("OOPS-W02 process metrics carry the heap limit, the container limit and the wall clock", async () => {
  const reg = M.createRegistry();
  const proc = M.registerProcessMetrics(reg, { component: "node", version: "test" });
  try {
    const p = parseExposition(await reg.metricsText());
    assert.equal(p.types.nodejs_heap_size_limit_bytes, "gauge");
    assert.ok(val(p, "nodejs_heap_size_limit_bytes") > val(p, "nodejs_heap_used_bytes"));
    assert.equal(val(p, "process_memory_limit_bytes"), M.memoryLimit());
    assert.ok(Math.abs(val(p, "trellis_time_seconds") - Date.now() / 1000) < 5);
  } finally { proc.stop(); }
});

test("OOPS-W03 stream caps: events 1000 always, live = TRELLIS_SYNC_LIVE_MAX_SUBS when shared spaces are on", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_LIVE_MAX_SUBS: "50" });
  const { nm, scrape } = bind(h);
  try {
    const p = await scrape();
    assert.equal(val(p, "trellis_sse_connections_limit", { channel: "events" }), 1000);
    assert.equal(val(p, "trellis_sse_connections_limit", { channel: "live" }), 50);
    assert.equal(val(p, "trellis_sse_connections", { channel: "live" }), 0);
  } finally { nm.stop(); await h.close(); }
  const off = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  const b = bind(off);
  try { assert.equal(val(await b.scrape(), "trellis_sse_connections_limit", { channel: "live" }), undefined, "no live channel, no cap series"); }
  finally { b.nm.stop(); await off.close(); }
});

test("OOPS-W06 the events stream cap gauge reports the configured TRELLIS_SYNC_EVENTS_MAX, not the default", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_EVENTS_MAX: "37" });
  const { nm, scrape } = bind(h);
  try {
    assert.equal(h.app.eventStream.stats().max, 37);
    assert.equal(val(await scrape(), "trellis_sse_connections_limit", { channel: "events" }), 37);
  } finally { nm.stop(); await h.close(); }
});

test("OOPS-W04 a sync upload from a device with a wrong clock is counted once; a correct clock is not", async () => {
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
  const { nm, scrape } = bind(h);
  try {
    assert.equal(val(await scrape(), "trellis_sync_clock_skew_warnings_total"), 0);
    const ok = await h.api("PUT", "/v1/data", { body: snap("d1", { a: task("a", "on time", { updatedAt: Date.now() }) }) });
    assert.equal(ok.status, 200); assert.equal(ok.json.clockSkewWarning, null);
    assert.equal(val(await scrape(), "trellis_sync_clock_skew_warnings_total"), 0);
    const skew = await h.api("PUT", "/v1/data", { body: snap("d2", { b: task("b", "from the future", { updatedAt: Date.now() + 3600e3 }) }, { savedAt: Date.now() + 3600e3 }) });
    assert.equal(skew.status, 200); assert.ok(skew.json.clockSkewWarning);
    assert.equal(val(await scrape(), "trellis_sync_clock_skew_warnings_total"), 1);
  } finally { nm.stop(); await h.close(); }
});

test("OOPS-W05 outgoing webhooks: retries, the dead letter after the last attempt, queue depth, overflow", async () => {
  const rx = await failingReceiver();
  let now = new Date(2026, 10, 17, 9, 0);
  const h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1" }, { clock: () => new Date(now) });
  const { nm, scrape } = bind(h);
  try {
    let p = await scrape();
    assert.equal(val(p, "trellis_webhook_deliveries_total", { outcome: "ok" }), 0);
    assert.equal(val(p, "trellis_webhook_queue_depth"), undefined, "no depth before the first scheduler run");
    assert.equal((await h.api("PATCH", "/v1/hooks", { body: { outgoing: [{ url: `${rx.base}/hook`, events: ["task.created"] }] } })).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { body: { input: "Webhook metrics" } })).status, 201);
    await h.app.pushHooks.idle();
    p = await scrape();
    assert.equal(val(p, "trellis_webhook_deliveries_total", { outcome: "retry" }), 1, "the first attempt failed and will be retried");
    // the scheduler sees one waiting delivery, then the retries at +1, +5, +30, +120 and +720 minutes: the sixth attempt
    // is the last, and the delivery is dropped (a dead letter)
    let t = now.getTime();
    for (const min of [1, 5, 30, 120, 720]) { t += min * 60000 + 1000; await h.app.pushHooks.tick(new Date(t)); }
    p = await scrape();
    assert.equal(val(p, "trellis_webhook_queue_depth"), 1, "depth as the last run found it, before its delivery");
    assert.equal(val(p, "trellis_webhook_deliveries_total", { outcome: "retry" }), 5);
    assert.equal(val(p, "trellis_webhook_deliveries_total", { outcome: "gave_up" }), 1);
    assert.equal(rx.hits(), 6);
    await h.app.pushHooks.tick(new Date(t + 60000));
    assert.equal(val(await scrape(), "trellis_webhook_queue_depth"), 0);
    // more waiting deliveries than a library's queue holds (a write queues at most 200 events; six writes of 200 new
    // tasks while the receiver is down make 1200): the oldest beyond 1000 are dropped unsent
    now = new Date(t + 120000);
    const many = {};
    for (let w = 0; w < 6; w++) {
      for (let i = 0; i < 200; i++) many[`m${w}_${i}`] = task(`m${w}_${i}`, `Task ${w} ${i}`, { createdAt: now.getTime(), updatedAt: now.getTime() });
      assert.equal((await h.api("PUT", "/v1/data", { body: snap("bulk", many) })).status, 200);
      await h.app.pushHooks.idle();
    }
    assert.equal(val(await scrape(), "trellis_webhook_deliveries_total", { outcome: "overflow" }), 200);
  } finally { nm.stop(); await h.close(); await rx.close(); }
});
