"use strict";
/** Kafka bus adapter against a real broker. Runs only when TRELLIS_TEST_KAFKA_BROKERS is set (host:port[,host:port]),
 *  e.g. a single-node KRaft broker in CI: test topics are created with replication factor 1. Optional:
 *  TRELLIS_TEST_KAFKA_SASL_MECHANISM / _USERNAME / _PASSWORD, TRELLIS_TEST_KAFKA_TLS=1 (+ TRELLIS_TEST_KAFKA_CA=path).
 *  Every run uses fresh topic and group names, so reruns against the same broker do not interfere. */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");
const kafka = require("../src/bus/kafka");
const { partitionForKey } = require("../src/bus/kafka-codec");

const BROKERS = process.env.TRELLIS_TEST_KAFKA_BROKERS || "";
const SKIP = !BROKERS && "TRELLIS_TEST_KAFKA_BROKERS is not set: the real-broker Kafka tests run in CI (single-node KRaft); set it to host:port to run them locally";
const RUN = crypto.randomBytes(4).toString("hex");
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 30000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) { if (await fn()) return; if (Date.now() > end) throw new Error("timed out waiting for " + what); await sleep(50); }
}
function opts(extra = {}) {
  const o = {
    brokers: BROKERS, autoCreate: { partitions: 3, replicationFactor: 1 },
    commitIntervalMs: 200, heartbeatIntervalMs: 1000, sessionTimeoutMs: 10000, rebalanceTimeoutMs: 20000,
    fetchMaxWaitMs: 200, subscribeTimeoutMs: 60000, retryBackoffMs: 50,
  };
  const mech = process.env.TRELLIS_TEST_KAFKA_SASL_MECHANISM;
  if (mech) o.sasl = { mechanism: mech, username: process.env.TRELLIS_TEST_KAFKA_SASL_USERNAME || "", password: process.env.TRELLIS_TEST_KAFKA_SASL_PASSWORD || "" };
  if (process.env.TRELLIS_TEST_KAFKA_TLS === "1") o.tls = process.env.TRELLIS_TEST_KAFKA_CA ? { ca: fs.readFileSync(process.env.TRELLIS_TEST_KAFKA_CA) } : true;
  return Object.assign(o, extra);
}
const quiet = { debug() {}, info() {}, warn() {}, error: (m, f) => console.error("kafka:", m, JSON.stringify(f || {})) };
const mk = extra => kafka.create(opts(extra), { logger: quiet });
const topicName = s => `trellis-it-${s}-${RUN}`;

describe("KAFKA-IT real broker", { skip: SKIP, timeout: 240000 }, () => {
  let pub;
  before(async () => { pub = mk(); await pub.start(); });
  after(async () => { if (pub) await pub.stop(); });

  test("KAFKA-IT-01 publish (acks=all, idempotent) and consume in queue mode with key, id and headers", async () => {
    const t = topicName("rt"); const a = mk(); await a.start();
    const got = [];
    const sub = await a.subscribe(t, { group: "it-rt-" + RUN, mode: "queue", onMessage: async m => { got.push(m); } });
    const r = await pub.publish(t, Buffer.from("hello"), { key: "user-1", id: "it-1", headers: { "content-type": "text/plain" } });
    assert.equal(r.partition, partitionForKey("user-1", 3), "murmur2 placement");
    await waitFor(() => got.length === 1, 30000, "delivery");
    assert.equal(got[0].id, "it-1"); assert.equal(got[0].key, "user-1"); assert.equal(got[0].value.toString(), "hello");
    assert.deepEqual(got[0].headers, { "content-type": "text/plain" }); assert.equal(got[0].attempt, 1);
    assert.equal(a.health().ok, true);
    await sub.close(); await a.stop();
  });

  test("KAFKA-IT-02 many concurrent publishes arrive once each, in order per key", async () => {
    const t = topicName("many"); const a = mk(); await a.start();
    const got = [];
    const sub = await a.subscribe(t, { group: "it-many-" + RUN, mode: "log", concurrency: 8, onMessage: async m => { got.push([m.key, Number(m.value.toString())]); } });
    await Promise.all(Array.from({ length: 300 }, (_, i) => pub.publish(t, Buffer.from(String(i)), { key: "k" + (i % 7), id: "m" + i, headers: {} })));
    await waitFor(() => got.length >= 300, 60000, "300 messages");
    await sleep(500);
    assert.equal(got.length, 300, "no duplicates");
    for (let k = 0; k < 7; k++) { const seq = got.filter(x => x[0] === "k" + k).map(x => x[1]); assert.deepEqual(seq, seq.slice().sort((x, y) => x - y), "order for k" + k); }
    await sub.close(); await a.stop();
  });

  test("KAFKA-IT-03 two members of one group share the partitions", async () => {
    const t = topicName("grp"); const g = "it-grp-" + RUN;
    const a = mk(), b = mk(); await a.start(); await b.start();
    const seen = { a: [], b: [] };
    const sa = await a.subscribe(t, { group: g, mode: "queue", onMessage: async m => { seen.a.push(m.id); } });
    const sb = await b.subscribe(t, { group: g, mode: "queue", onMessage: async m => { seen.b.push(m.id); } });
    await waitFor(() => { const pa = a.health().detail.subscriptions[0], pb = b.health().detail.subscriptions[0]; return pa.state === "stable" && pb.state === "stable" && pa.partitions.length + pb.partitions.length === 3 && pa.partitions.length && pb.partitions.length; }, 60000, "split assignment");
    for (let i = 0; i < 60; i++) await pub.publish(t, Buffer.from("x"), { key: "key-" + i, id: "g" + i, headers: {} });
    await waitFor(() => seen.a.length + seen.b.length >= 60, 60000, "all delivered");
    assert.equal(new Set([...seen.a, ...seen.b]).size, 60);
    assert.ok(seen.a.length && seen.b.length);
    await sb.close(); await sa.close(); await a.stop(); await b.stop();
  });

  test("KAFKA-IT-04 broadcast instances start at the latest offset and each get every new message", async () => {
    const t = topicName("bc");
    await pub.publish(t, Buffer.from("old"), { key: null, id: "old", headers: {} });
    const a = mk(), b = mk(); await a.start(); await b.start();
    const ga = [], gb = [];
    const sa = await a.subscribe(t, { group: "it-bc-" + RUN, mode: "broadcast", onMessage: async m => { ga.push(m.id); } });
    const sb = await b.subscribe(t, { group: "it-bc-" + RUN, mode: "broadcast", onMessage: async m => { gb.push(m.id); } });
    for (let i = 0; i < 5; i++) await pub.publish(t, Buffer.from("new"), { key: "n" + i, id: "new" + i, headers: {} });
    await waitFor(() => ga.length >= 5 && gb.length >= 5, 30000, "fan-out");
    assert.ok(!ga.includes("old") && !gb.includes("old"));
    await sa.close(); await sb.close(); await a.stop(); await b.stop();
  });

  test("KAFKA-IT-05 commits survive a restart; a rejecting handler is redelivered", async () => {
    const t = topicName("commit"); const g = "it-commit-" + RUN;
    const a = mk(); await a.start();
    const calls = []; let failed = false;
    let sub = await a.subscribe(t, { group: g, mode: "log", onMessage: async m => {
      calls.push([m.id, m.attempt]);
      if (m.id === "c1" && !failed) { failed = true; throw new Error("transient"); }
    } });
    for (let i = 0; i < 3; i++) await pub.publish(t, Buffer.from(String(i)), { key: "same", id: "c" + i, headers: {} });
    await waitFor(() => calls.some(c => c[0] === "c2"), 30000, "c2");
    assert.deepEqual(calls, [["c0", 1], ["c1", 1], ["c1", 2], ["c2", 1]]);
    await sub.close();
    const again = [];
    sub = await a.subscribe(t, { group: g, mode: "log", onMessage: async m => { again.push(m.id); } });
    await pub.publish(t, Buffer.from("3"), { key: "same", id: "c3", headers: {} });
    await waitFor(() => again.includes("c3"), 30000, "c3");
    assert.deepEqual(again, ["c3"], "nothing already handled is redelivered");
    await sub.close(); await a.stop();
  });
});
