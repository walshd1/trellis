"use strict";
/**
 * RabbitMQ bus adapter (src/bus/amqp.js) against a REAL RabbitMQ. Runs only when TRELLIS_TEST_AMQP_URL is set (the CI
 * job starts a broker and sets it, e.g. amqp://guest:guest@127.0.0.1:5672/); skipped otherwise. Every run uses its own
 * exchange/queue prefix and deletes what it declared, so it can share a broker. IDs AMQP-I01 ...
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const amqp = require("../src/bus/amqp");
const { Connection } = require("../src/bus/amqp-conn");

const URL_ = process.env.TRELLIS_TEST_AMQP_URL || "";
const SKIP = !URL_ && "TRELLIS_TEST_AMQP_URL is not set: the RabbitMQ integration tests need a real broker (they run in CI)";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(pred, ms = 10000, what = "condition") {
  const t0 = Date.now();
  for (;;) { if (await pred()) return; if (Date.now() - t0 > ms) throw new Error("timed out waiting for " + what); await sleep(20); }
}

if (SKIP) test("AMQP-I00 RabbitMQ integration", { skip: SKIP }, () => {});
else describe("AMQP adapter against a real RabbitMQ", () => {
  const prefix = "trellis-it-" + crypto.randomBytes(4).toString("hex");
  const base = { url: URL_, allowPlaintext: true /* test broker on a CI service network */, prefix, reconnect: { baseMs: 100, maxMs: 1000 }, stopTimeoutMs: 5000 };
  const mk = (extra = {}) => amqp.create(Object.assign({}, base, extra), {});
  const declared = new Set();
  let admin, ach;

  /** A raw connection for checks the adapter does not expose: consumer counts and reading a DLQ. */
  before(async () => {
    admin = new Connection(amqp.buildConfig({ url: URL_, allowPlaintext: true }).conn);
    await admin.open(); ach = await admin.openChannel();
  });
  after(async () => {
    if (!admin) return;
    for (const q of declared) { try { await ach.rpc("queue.delete", { queue: q }, "queue.delete-ok"); } catch { ach = await admin.openChannel(); } }
    for (const x of [prefix, prefix + ".dlx"]) { try { await ach.rpc("exchange.delete", { exchange: x }, "exchange.delete-ok"); } catch { ach = await admin.openChannel(); } }
    await admin.close();
  });
  const consumers = async q => (await ach.rpc("queue.declare", { queue: q, passive: true }, "queue.declare-ok")).consumerCount;
  const track = (...qs) => qs.forEach(q => { declared.add(q); declared.add(q + ".dlq"); });

  test("AMQP-I01 publish is confirmed; a queue-mode subscriber gets id, key, headers and value", async () => {
    const a = mk(); await a.start();
    try {
      assert.equal(a.health().ok, true);
      const got = [];
      await a.subscribe("task.created", { group: "g1", mode: "queue", onMessage: async m => { got.push(m); } });
      track(`${prefix}.q.g1.task.created`);
      await a.publish("task.created", Buffer.from('{"n":1}'), { key: "acct-1", id: "evt-1", headers: { sig: "abc" } });
      await waitFor(() => got.length === 1, 5000, "delivery");
      assert.deepEqual([got[0].id, got[0].key, got[0].value.toString(), got[0].headers.sig, got[0].attempt], ["evt-1", "acct-1", '{"n":1}', "abc", 1]);
    } finally { await a.stop(); }
  });

  test("AMQP-I02 a rejecting handler dead-letters via the DLX into <queue>.dlq with x-death", async () => {
    const a = mk(); await a.start();
    const q = `${prefix}.q.dl.task.deleted`; track(q);
    try {
      await a.subscribe("task.deleted", { group: "dl", mode: "queue", onMessage: async () => { throw new Error("no"); } });
      await a.publish("task.deleted", Buffer.from("{}"), { id: "d1" });
      const dch = await admin.openChannel(); const seen = [];
      dch.on("deliver", d => { seen.push(d); dch.ack(d.deliveryTag); });
      await dch.rpc("basic.consume", { queue: q + ".dlq", consumerTag: "it-dlq" }, "basic.consume-ok");
      await waitFor(() => seen.length === 1, 10000, "dead letter");
      assert.equal(seen[0].props.messageId, "d1");
      const death = seen[0].props.headers["x-death"][0];
      assert.equal(death.queue, q); assert.equal(death.reason, "rejected");
      assert.equal(amqp.toMessage(seen[0]).attempt, 2, "attempt counts the death");
      await dch.close();
    } finally { await a.stop(); }
  });

  test("AMQP-I03 competing consumers, broadcast fan-out and per-key order in log mode", async () => {
    const a = mk(), b = mk(); await Promise.all([a.start(), b.start()]);
    try {
      const qa = [], qb = [], ba = [], bb = [], log = { k1: [], k2: [] };
      await a.subscribe("w.job", { group: "w", mode: "queue", onMessage: async m => { qa.push(m.id); } });
      await b.subscribe("w.job", { group: "w", mode: "queue", onMessage: async m => { qb.push(m.id); } });
      await a.subscribe("w.flush", { mode: "broadcast", group: "it", onMessage: async m => { ba.push(m.id); } });
      await b.subscribe("w.flush", { mode: "broadcast", group: "it", onMessage: async m => { bb.push(m.id); } });
      await a.subscribe("w.audit", { group: "au", mode: "log", concurrency: 4, onMessage: async m => { await sleep(Math.random() * 10); log[m.key].push(m.id); } });
      track(`${prefix}.q.w.w.job`, `${prefix}.log.au.w.audit`); declared.add(`${prefix}.b.it.w.flush.dlq`);
      for (let i = 0; i < 20; i++) await a.publish("w.job", Buffer.from("{}"), { id: "j" + i });
      for (let i = 0; i < 3; i++) await a.publish("w.flush", Buffer.from("{}"), { id: "f" + i });
      for (let i = 0; i < 5; i++) for (const k of ["k1", "k2"]) await a.publish("w.audit", Buffer.from("{}"), { key: k, id: `${k}-${i}` });
      await waitFor(() => qa.length + qb.length === 20 && ba.length === 3 && bb.length === 3 && log.k1.length === 5 && log.k2.length === 5, 10000, "deliveries");
      assert.equal(new Set([...qa, ...qb]).size, 20);
      assert.deepEqual(log.k1, [0, 1, 2, 3, 4].map(i => "k1-" + i)); assert.deepEqual(log.k2, [0, 1, 2, 3, 4].map(i => "k2-" + i));
    } finally { await Promise.all([a.stop(), b.stop()]); }
  });

  test("AMQP-I04 prefetch bounds running handlers; a 1 MiB body is split and reassembled", async () => {
    const a = mk(); await a.start();
    try {
      let running = 0, max = 0, done = 0; let big = null;
      await a.subscribe("p.job", { group: "p", mode: "queue", concurrency: 2, onMessage: async () => { running++; max = Math.max(max, running); await sleep(60); running--; done++; } });
      await a.subscribe("p.blob", { group: "p", mode: "queue", onMessage: async m => { big = m.value; } });
      track(`${prefix}.q.p.p.job`, `${prefix}.q.p.p.blob`);
      await Promise.all([...Array(8).keys()].map(i => a.publish("p.job", Buffer.from("{}"), { id: "p" + i })));
      const body = crypto.randomBytes(1024 * 1024);
      await a.publish("p.blob", body, { id: "blob" });
      await waitFor(() => done === 8 && big, 10000, "work");
      assert.equal(max, 2); assert.ok(big.equals(body));
    } finally { await a.stop(); }
  });

  test("AMQP-I05 a dropped connection reconnects and re-subscribes exactly once", async () => {
    const a = mk(); await a.start();
    const q = `${prefix}.q.r.r.evt`; track(q);
    try {
      const got = [];
      await a.subscribe("r.evt", { group: "r", mode: "queue", onMessage: async m => { got.push(m.id); } });
      assert.equal(await consumers(q), 1);
      a.conn.socket.destroy(); // simulate a network cut (internal handle; test only)
      await waitFor(async () => a.health().ok && a.health().detail.reconnects === 1 && (await consumers(q)) === 1, 10000, "reconnect");
      await sleep(300); assert.equal(await consumers(q), 1, "no duplicate consumer");
      await a.publish("r.evt", Buffer.from("{}"), { id: "after" });
      await waitFor(() => got.includes("after"), 5000, "delivery after reconnect");
    } finally { await a.stop(); }
  });

  test("AMQP-I06 stop() lets the running handler finish and ack; a wrong password is ACCESS_REFUSED", async () => {
    const a = mk(); await a.start();
    const q = `${prefix}.q.s.s.job`; track(q);
    let release, started = false, finished = false;
    await a.subscribe("s.job", { group: "s", mode: "queue", onMessage: async () => { started = true; await new Promise(r => { release = r; }); finished = true; } });
    await a.publish("s.job", Buffer.from("{}"), { id: "s1" });
    await waitFor(() => started, 5000, "handler");
    const stopping = a.stop(); await sleep(100); release(); await stopping;
    assert.equal(finished, true);
    const ok = await ach.rpc("queue.declare", { queue: q, passive: true }, "queue.declare-ok");
    assert.equal(ok.messageCount, 0, "acked, not requeued");
    const u = new URL(URL_); u.password = "definitely-wrong-" + crypto.randomBytes(3).toString("hex");
    const bad = amqp.create(Object.assign({}, base, { url: u.toString(), startTimeoutMs: 3000 }), {});
    await assert.rejects(bad.start(), e => e.code === 403 || /closed the connection during the handshake/.test(e.message));
  });
});
