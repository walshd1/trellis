"use strict";
/**
 * RabbitMQ bus adapter (src/bus/amqp.js, amqp-conn.js, amqp-codec.js) against a fake broker that speaks the AMQP 0-9-1
 * subset over a local socket (test/fixtures/fake-amqp.js, its own codec). 127.0.0.1 only; no real broker (that is
 * bus-amqp.integration.test.js, CI only). IDs AMQP-01 ...
 */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const C = require("../src/bus/amqp-codec");
const amqp = require("../src/bus/amqp");
const { createLogger } = require("../src/log");
const { startFakeAmqp, fakeFrame, fakeMethod, W } = require("./fixtures/fake-amqp");

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(pred, ms = 4000, what = "condition") {
  const t0 = Date.now();
  for (;;) { if (await pred()) return; if (Date.now() - t0 > ms) throw new Error("timed out waiting for " + what); await sleep(10); }
}
function capture() { const lines = []; return { lines, logger: createLogger("debug", l => lines.push(l)) }; }
const FAST = { reconnect: { baseMs: 20, maxMs: 200 }, startTimeoutMs: 3000, stopTimeoutMs: 1000 };
const mk = (fake, extra = {}, logger) => amqp.create(Object.assign({ url: fake.url() }, FAST, extra), { logger: logger || capture().logger });
const live = (fake, q) => { const x = fake.queues.get(q); return x ? x.consumers.filter(c => !c.conn.closed && !c.conn.frozen).length : 0; };

describe("AMQP codec", () => {
  test("AMQP-01 encodings match the specification byte for byte", () => {
    assert.deepEqual([...C.PROTOCOL_HEADER], [65, 77, 81, 80, 0, 0, 9, 1]);
    // connection.tune-ok on channel 0: type 1, channel 0, size 12, class 10 method 31, short 2047, long 131072, short 60, frame-end
    assert.equal(C.methodFrame(0, "connection.tune-ok", { channelMax: 2047, frameMax: 131072, heartbeat: 60 }).toString("hex"),
      "010000" + "0000000c" + "000a001f" + "07ff" + "00020000" + "003c" + "ce");
    // queue.declare bits: passive=1 durable=2 exclusive=4 auto-delete=8 no-wait=16 packed into one octet after the queue name
    const qd = C.methodFrame(3, "queue.declare", { queue: "q", durable: true, exclusive: true, arguments: {} });
    assert.equal(qd.subarray(7).toString("hex"), "0032000a" + "0000" + "0171" + "06" + "00000000" + "ce");
    const nack = C.methodFrame(1, "basic.nack", { deliveryTag: 5, multiple: true, requeue: true });
    assert.equal(nack.subarray(11, 20).toString("hex"), "0000000000000005" + "03");
    // content header: class 60, weight 0, body size, flags content-type|headers|delivery-mode|message-id = 0xB080
    const h = C.headerFrame(1, 300, { contentType: "application/json", headers: {}, deliveryMode: 2, messageId: "m" });
    assert.equal(h.readUInt16BE(7), 60); assert.equal(h.readUInt16BE(9), 0); assert.equal(Number(h.readBigUInt64BE(11)), 300);
    assert.equal(h.readUInt16BE(19), 0xb080);
    assert.deepEqual(C.decodeHeader(h.subarray(7, h.length - 1)).props, { contentType: "application/json", headers: Object.create(null), deliveryMode: 2, messageId: "m" });
    // body frames: payload at most frame-max - 8
    const bf = C.bodyFrames(1, Buffer.alloc(10000), 4096);
    const sizes = []; for (let i = 0; i < bf.length; i += 3) sizes.push(bf[i].readUInt32BE(3));
    assert.deepEqual(sizes, [4088, 4088, 1824]);
    assert.deepEqual(C.bodyFrames(1, Buffer.alloc(0), 4096), [], "an empty body has no body frames");
  });

  test("AMQP-02 field tables round-trip with RabbitMQ's type letters", () => {
    const e = new C.Enc();
    e.table({ s: "text", n: 42, neg: -7, big: 2 ** 40, f: 1.5, t: true, nul: null, arr: ["a", 1, { x: "y" }], nested: { deep: { deeper: "z" } }, bin: Buffer.from([1, 2]) });
    const d = new C.Dec(e.done()).table();
    assert.equal(d.s, "text"); assert.equal(d.n, 42); assert.equal(d.neg, -7); assert.equal(d.big, 2 ** 40); assert.equal(d.f, 1.5);
    assert.equal(d.t, true); assert.equal(d.nul, null); assert.equal(d.arr[0], "a"); assert.equal(d.arr[2].x, "y");
    assert.equal(d.nested.deep.deeper, "z"); assert.deepEqual([...d.bin], [1, 2]);
    assert.equal(Object.getPrototypeOf(d), null, "decoded tables have no prototype");
    const pp = new C.Enc(); pp.table({ ["__proto__"]: { polluted: "yes" } });
    const back = new C.Dec(pp.done()).table();
    assert.equal(({}).polluted, undefined, "no prototype pollution"); assert.equal(back["__proto__"].polluted, "yes", "kept as plain data");
  });

  test("AMQP-03 the decoder and frame reader refuse malformed input from the broker", () => {
    const bad = (fn, code) => assert.throws(fn, e => e instanceof C.AmqpError && e.code === code);
    bad(() => new C.Dec(Buffer.from([0, 0, 0, 9, 1, 0x61])).table(), 502); // truncated table
    bad(() => new C.Dec(Buffer.from([0, 0, 0, 3, 1, 0x61, 0x5a])).table(), 502); // unknown field type Z
    let deep = Buffer.from([0x56]); // V
    for (let i = 0; i < 20; i++) { const inner = Buffer.concat([Buffer.from([1, 0x6b]), deep]); const len = Buffer.alloc(4); len.writeUInt32BE(inner.length); deep = Buffer.concat([Buffer.from([0x46]), len, inner]); }
    bad(() => new C.Dec(deep.subarray(1)).table(), 502); // tables nested 20 deep
    bad(() => new C.Dec(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])).u64(), 502);
    bad(() => C.decodeMethod(Buffer.from([0, 99, 0, 1])), 540);
    bad(() => C.decodeMethod(Buffer.from([0, 10, 0, 60, 5, 0x41])), 502); // connection.blocked with a short string cut short
    const r = () => new C.FrameReader(4096);
    bad(() => r().push(Buffer.from([9, 0, 0, 0, 0, 0, 0, 0xce])), 501);
    bad(() => r().push(Buffer.from([1, 0, 0, 0x00, 0x98, 0x96, 0x80])), 501); // 10 MB frame: refused from the 7-byte header alone
    bad(() => r().push(Buffer.from([8, 0, 0, 0, 0, 0, 0, 0x00])), 501); // bad frame-end
    bad(() => r().push(Buffer.from([8, 0, 1, 0, 0, 0, 0, 0xce])), 501); // heartbeat on channel 1
    bad(() => r().push(Buffer.from([0x41, 0x4d, 0x51, 0x50, 0, 0, 9, 1])), 540); // broker answered with its protocol header
    const fr = r(); const f = C.methodFrame(0, "connection.close-ok", {});
    assert.deepEqual(fr.push(f.subarray(0, 5)), []); assert.equal(fr.push(f.subarray(5)).length, 1, "frames split across chunks reassemble");
  });
});

describe("AMQP configuration", () => {
  test("AMQP-04 URLs parse per the RabbitMQ URI spec; plaintext to a non-loopback host is refused; the password is masked", () => {
    const p = amqp.parseUrl("amqps://bus%40x:p%2Fw@mq.example.org/tr%2Fellis?heartbeat=15&frame_max=65536&auth_mechanism=external");
    assert.deepEqual([p.tls, p.host, p.port, p.username, p.password, p.vhost, p.heartbeat, p.frameMax, p.mechanism], [true, "mq.example.org", 5671, "bus@x", "p/w", "tr/ellis", 15, 65536, "EXTERNAL"]);
    assert.equal(amqp.parseUrl("amqp://h").vhost, "/"); assert.equal(amqp.parseUrl("amqp://h/").port, 5672);
    assert.equal(amqp.maskUrl(amqp.parseUrl("amqp://u:hunter2-secret@10.0.0.5:5673/v")), "amqp://u:***@10.0.0.5:5673/v");
    assert.throws(() => amqp.create({ url: "amqp://u:hunter2-secret@mq.example.org" }), e => /refusing plaintext/.test(e.message) && !e.message.includes("hunter2"));
    assert.throws(() => amqp.create({ url: "amqp://10.1.2.3" }), /refusing plaintext/);
    assert.ok(amqp.create({ url: "amqp://u:p@mq.example.org", allowPlaintext: true }));
    assert.ok(amqp.create({ url: "amqp://127.0.0.2" })); assert.ok(amqp.create({ url: "amqp://localhost" })); assert.ok(amqp.create({ url: "amqp://[::1]" }));
    assert.ok(amqp.create({ url: "amqps://u:p@mq.example.org" }));
    assert.throws(() => amqp.create({ url: "http://x" }), /amqp:\/\//);
    assert.throws(() => amqp.create({ url: "amqp://127.0.0.1", mechanism: "EXTERNAL" }), /EXTERNAL needs amqps/);
    assert.throws(() => amqp.create({ url: "amqp://127.0.0.1", mechanism: "SCRAM-SHA-256" }), /not supported/);
  });

  test("AMQP-05 attempt comes from x-trellis-attempt, x-death counts and redelivery; broker headers are not passed on", () => {
    const d = (headers, redelivered = false) => ({ redelivered, body: Buffer.from("{}"), props: { messageId: "m1", headers } });
    assert.equal(amqp.toMessage(d({})).attempt, 1);
    assert.equal(amqp.toMessage(d({}, true)).attempt, 2);
    assert.equal(amqp.toMessage(d({ "x-trellis-attempt": "3" })).attempt, 3);
    assert.equal(amqp.toMessage(d({ "x-death": [{ count: 2, queue: "a" }, { count: 1, queue: "b" }] })).attempt, 4);
    assert.equal(amqp.toMessage(d({ "x-delivery-count": 2 }, true)).attempt, 3, "quorum x-delivery-count wins over the redelivered flag");
    const m = amqp.toMessage(d({ "x-trellis-key": "k", a: "b", n: 5, "x-death": [], "x-first-death-queue": "q", tbl: { x: 1 }, ["__proto__"]: "p" }));
    assert.equal(m.key, "k"); assert.deepEqual(m.headers, { a: "b", n: "5" }); assert.equal(m.id, "m1");
  });
});

describe("AMQP adapter against the fake broker", () => {
  let fake;
  before(async () => { fake = await startFakeAmqp({ frameMax: 8192, heartbeat: 10, users: { guest: "guest", bus: "s3cr3t-P@ss-word" } }); });
  after(async () => { await fake.close(); });

  test("AMQP-06 handshake: SASL PLAIN, client capabilities, tune negotiation, vhost", async () => {
    const before = fake.startOks.length;
    const a = mk(fake, { heartbeat: 5, frameMax: 1048576 });
    await a.start();
    try {
      const so = fake.startOks[before];
      assert.equal(so.mechanism, "PLAIN");
      assert.deepEqual(so.response, Buffer.from("\0guest\0guest"));
      for (const cap of ["publisher_confirms", "basic.nack", "consumer_cancel_notify", "connection.blocked", "authentication_failure_close"]) assert.equal(so.clientProperties.capabilities[cap], true, cap);
      const tune = fake.tuneOks[fake.tuneOks.length - 1];
      assert.equal(tune.frameMax, 8192, "frame-max: the smaller of the two"); assert.equal(tune.heartbeat, 5, "heartbeat: the smaller nonzero value");
      assert.equal(fake.methods("connection.open").pop().args.virtualHost, "/");
      const h = a.health(); assert.equal(h.ok, true); assert.equal(h.detail.state, "open"); assert.equal(h.detail.heartbeat, 5);
      const ex = fake.methods("exchange.declare").slice(-2).map(f => [f.args.exchange, f.args.type, !!(f.args.bits & 2)]);
      assert.deepEqual(ex, [["trellis", "topic", true], ["trellis.dlx", "direct", true]]);
      assert.ok(fake.methods("confirm.select").length >= 1);
    } finally { await a.stop(); }
    assert.equal(a.health().ok, false);
  });

  test("AMQP-07 a refused login fails start() at once with ACCESS_REFUSED; no credential in any log line", async () => {
    const { lines, logger } = capture();
    const a = amqp.create(Object.assign({ url: fake.url("bus", "wrong-pass-1234") }, FAST), { logger });
    const t0 = Date.now();
    await assert.rejects(a.start(), e => e.code === 403 && /ACCESS_REFUSED/.test(e.message));
    assert.ok(Date.now() - t0 < 2000, "an auth failure is not retried at start");
    assert.ok(lines.length > 0 && lines.every(l => !l.includes("wrong-pass-1234")), lines.join("\n"));
    assert.ok(lines.some(l => /amqp:\/\/(bus:\*\*\*|<redacted>)@127\.0\.0\.1:\d+/.test(l)), "the masked URL is logged");
  });

  test("AMQP-08 credentials are masked in every log line across connect, loss, reconnect and stop", async () => {
    const { lines, logger } = capture();
    const a = amqp.create(Object.assign({ url: fake.url("bus", "s3cr3t-P@ss-word") }, FAST), { logger });
    await a.start();
    const n = fake.connections;
    fake.closeConnections();
    await waitFor(() => fake.connections > n && a.health().ok, 4000, "reconnect");
    await a.stop();
    const all = lines.join("\n");
    assert.ok(!all.includes("s3cr3t") && !all.includes(encodeURIComponent("s3cr3t-P@ss-word")), all);
    assert.match(all, /connection lost/); assert.match(all, /CONNECTION_FORCED/, "the broker's reply code and text are surfaced");
    assert.match(all, /amqp:\/\/(bus:\*\*\*|<redacted>)@127\.0\.0\.1/, "masked by the adapter (and again by the log scrubber)");
  });

  test("AMQP-09 publish resolves on basic.ack and carries the message properties", async () => {
    const a = mk(fake); await a.start();
    try {
      const n = fake.published.length;
      await a.publish("task.created", Buffer.from('{"x":1}'), { key: "acct-1", id: "evt-1", headers: { "trellis-sig": "abc" } });
      const m = fake.published[n];
      assert.equal(m.exchange, "trellis"); assert.equal(m.routingKey, "task.created");
      assert.equal(m.props.messageId, "evt-1"); assert.equal(m.props.deliveryMode, 2); assert.equal(m.props.contentType, "application/json");
      assert.deepEqual(m.props.headers, { "trellis-sig": "abc", "x-trellis-key": "acct-1" });
      assert.ok(Math.abs(m.props.timestamp - Date.now() / 1000) < 10);
      await a.publish("task.created", Buffer.alloc(0), { key: null, id: "evt-empty", headers: {} });
      assert.equal(fake.published[n + 1].body.length, 0); assert.ok(!("x-trellis-key" in fake.published[n + 1].props.headers));
      await assert.rejects(a.publish("task.*", Buffer.from("{}"), { id: "x" }), /bad topic/);
      await assert.rejects(a.publish("t", "not a buffer", { id: "x" }), /Buffer/);
      await assert.rejects(a.publish("t", Buffer.from("{}"), { id: "" }), /id/);
      await assert.rejects(a.publish("t", Buffer.from("{}"), { id: "x", headers: { n: 1 } }), /must be a string/);
    } finally { await a.stop(); }
    await assert.rejects(a.publish("t", Buffer.from("{}"), { id: "x" }), /not started/);
  });

  test("AMQP-10 basic.nack rejects; batched acks with multiple=1 settle every earlier publish; a missing confirm times out", async () => {
    const a = mk(fake, { confirmTimeoutMs: 300 }); await a.start();
    try {
      fake.confirmMode = "batch"; // the fake acks every third publish (delivery tags 3, 6, ...) with multiple=1
      const ps = [1, 2, 3].map(i => a.publish("t.b", Buffer.from("{}"), { id: "b" + i }));
      await Promise.all(ps);
      fake.confirmMode = "nack";
      await assert.rejects(a.publish("t.n", Buffer.from("{}"), { id: "n1" }), e => e.code === "AMQP_NACK");
      fake.confirmMode = "hold";
      await assert.rejects(a.publish("t.h", Buffer.from("{}"), { id: "h1" }), e => e.code === "AMQP_CONFIRM_TIMEOUT");
    } finally { fake.confirmMode = null; await a.stop(); }
  });

  test("AMQP-11 at most maxPendingConfirms unconfirmed publishes: the next one waits (backpressure) and times out", async () => {
    const a = mk(fake, { maxPendingConfirms: 2, publishTimeoutMs: 300, confirmTimeoutMs: 5000, stopTimeoutMs: 100 }); await a.start();
    fake.confirmMode = "hold";
    try {
      const n = fake.published.length;
      const p1 = a.publish("t.p", Buffer.from("{}"), { id: "p1" }), p2 = a.publish("t.p", Buffer.from("{}"), { id: "p2" });
      p1.catch(() => {}); p2.catch(() => {});
      await assert.rejects(a.publish("t.p", Buffer.from("{}"), { id: "p3" }), e => e.code === "AMQP_PUBLISH_TIMEOUT" && /unconfirmed/.test(e.message));
      assert.equal(fake.published.length - n, 2, "the third publish never reached the broker");
      assert.equal(a.health().detail.pendingConfirms, 2);
    } finally { fake.confirmMode = null; await a.stop(); }
  });

  test("AMQP-12 queue mode: quorum queue with dead-letter arguments and a bound DLQ; competing consumers share the work", async () => {
    const a = mk(fake), b = mk(fake), pub = mk(fake);
    await Promise.all([a.start(), b.start(), pub.start()]);
    const seen = { a: [], b: [] };
    try {
      await a.subscribe("task.updated", { group: "sync", mode: "queue", concurrency: 1, onMessage: async m => { seen.a.push(m.id); } });
      await b.subscribe("task.updated", { group: "sync", mode: "queue", concurrency: 1, onMessage: async m => { seen.b.push(m.id); } });
      const q = fake.queues.get("trellis.q.sync.task.updated");
      assert.ok(q && q.durable && !q.exclusive);
      assert.deepEqual(q.args, { "x-queue-type": "quorum", "x-dead-letter-exchange": "trellis.dlx", "x-dead-letter-routing-key": "trellis.q.sync.task.updated" });
      assert.ok(fake.queues.get("trellis.q.sync.task.updated.dlq").durable);
      assert.ok(fake.bindings.some(x => x.queue === "trellis.q.sync.task.updated.dlq" && x.exchange === "trellis.dlx" && x.routingKey === "trellis.q.sync.task.updated"));
      assert.ok(fake.bindings.some(x => x.queue === "trellis.q.sync.task.updated" && x.exchange === "trellis" && x.routingKey === "task.updated"));
      for (let i = 0; i < 10; i++) await pub.publish("task.updated", Buffer.from("{}"), { id: "u" + i });
      await waitFor(() => seen.a.length + seen.b.length === 10, 3000, "10 deliveries");
      assert.ok(seen.a.length > 0 && seen.b.length > 0, "both consumers got work");
      assert.equal(new Set([...seen.a, ...seen.b]).size, 10, "each message once");
      await waitFor(() => q.consumers.every(c => c.ch.unacked.size === 0), 2000, "acks");
    } finally { await Promise.all([a.stop(), b.stop(), pub.stop()]); }
  });

  test("AMQP-13 a rejecting handler nacks without requeue: the broker dead-letters to trellis.dlx -> <queue>.dlq", async () => {
    const a = mk(fake); await a.start();
    const calls = [];
    try {
      await a.subscribe("task.deleted", { group: "dl", mode: "queue", onMessage: async m => { calls.push(m); throw new Error("handler says no"); } });
      await a.publish("task.deleted", Buffer.from('{"t":1}'), { key: "k9", id: "d1" });
      const dlq = () => fake.queues.get("trellis.q.dl.task.deleted.dlq").messages;
      await waitFor(() => dlq().length === 1, 2000, "dead letter");
      assert.equal(calls.length, 1, "not requeued to the same consumer");
      const nk = fake.methods("basic.nack").pop(); assert.equal(nk.args.bits & 2, 0, "requeue=0");
      const dm = dlq()[0];
      assert.equal(dm.props.messageId, "d1"); assert.equal(dm.props.headers["x-death"][0].queue, "trellis.q.dl.task.deleted");
      assert.equal(dm.props.headers["x-death"][0].reason, "rejected");
    } finally { await a.stop(); }
  });

  test("AMQP-14 broadcast mode: a server-named exclusive auto-delete queue per subscriber; each gets every message", async () => {
    const a = mk(fake), b = mk(fake); await Promise.all([a.start(), b.start()]);
    const seen = { a: [], b: [] };
    try {
      await a.subscribe("cache.flush", { mode: "broadcast", onMessage: async m => { seen.a.push(m.id); } });
      await b.subscribe("cache.flush", { mode: "broadcast", group: "web", onMessage: async m => { seen.b.push(m.id); } });
      const decl = fake.methods("queue.declare").filter(f => f.args.queue === "").slice(-2);
      assert.equal(decl.length, 2);
      for (const d of decl) { assert.equal(d.args.bits & 0b1110, 0b1100, "exclusive + auto-delete, not durable"); assert.equal(d.args.arguments["x-dead-letter-exchange"], "trellis.dlx"); }
      assert.ok(fake.queues.has("trellis.b.default.cache.flush.dlq") && fake.queues.has("trellis.b.web.cache.flush.dlq"));
      for (let i = 0; i < 3; i++) await a.publish("cache.flush", Buffer.from("{}"), { id: "f" + i });
      await waitFor(() => seen.a.length === 3 && seen.b.length === 3, 2000, "fan-out");
    } finally { await Promise.all([a.stop(), b.stop()]); }
    await waitFor(() => [...fake.queues.keys()].filter(k => k.startsWith("amq.gen-")).length === 0, 2000, "exclusive queues go with their connection");
  });

  test("AMQP-15 log mode: single-active-consumer quorum queue; one handler per key at a time, keys in parallel, order kept", async () => {
    const a = mk(fake); await a.start();
    const got = { k1: [], k2: [] }; let active = 0, maxActive = 0; const perKey = { k1: 0, k2: 0 }; let perKeyMax = 0;
    try {
      await a.subscribe("audit.entry", { group: "audit", mode: "log", concurrency: 4, onMessage: async m => {
        active++; perKey[m.key]++; maxActive = Math.max(maxActive, active); perKeyMax = Math.max(perKeyMax, perKey[m.key]);
        await sleep(5 + Math.floor(Math.random() * 15));
        got[m.key].push(m.id); active--; perKey[m.key]--;
      } });
      const q = fake.queues.get("trellis.log.audit.audit.entry");
      assert.equal(q.args["x-single-active-consumer"], true); assert.equal(q.args["x-queue-type"], "quorum");
      const ps = [];
      for (let i = 0; i < 6; i++) { ps.push(a.publish("audit.entry", Buffer.from("{}"), { key: "k1", id: "k1-" + i })); ps.push(a.publish("audit.entry", Buffer.from("{}"), { key: "k2", id: "k2-" + i })); }
      await Promise.all(ps);
      await waitFor(() => got.k1.length === 6 && got.k2.length === 6, 4000, "log deliveries");
      assert.deepEqual(got.k1, [0, 1, 2, 3, 4, 5].map(i => "k1-" + i)); assert.deepEqual(got.k2, [0, 1, 2, 3, 4, 5].map(i => "k2-" + i));
      assert.equal(perKeyMax, 1, "never two handlers for one key"); assert.equal(maxActive, 2, "different keys run in parallel");
    } finally { await a.stop(); }
  });

  test("AMQP-16 prefetch = concurrency (basic.qos); never more than that many unacked deliveries or running handlers", async () => {
    const a = mk(fake); await a.start();
    let running = 0, maxRunning = 0, done = 0; const gates = [];
    try {
      fake.maxUnacked = 0;
      await a.subscribe("job.run", { group: "workers", mode: "queue", concurrency: 3, onMessage: async () => {
        running++; maxRunning = Math.max(maxRunning, running);
        await new Promise(r => gates.push(r)); running--; done++;
      } });
      assert.equal(fake.methods("basic.qos").pop().args.prefetchCount, 3);
      for (let i = 0; i < 9; i++) await a.publish("job.run", Buffer.from("{}"), { id: "j" + i });
      await waitFor(() => gates.length === 3, 2000, "3 running");
      await sleep(100);
      assert.equal(gates.length, 3); assert.equal(fake.maxUnacked, 3);
      assert.equal(fake.queues.get("trellis.q.workers.job.run").messages.length, 6, "the rest wait at the broker");
      while (done < 9) { const g = gates.shift(); if (g) g(); await sleep(5); }
      assert.equal(maxRunning, 3); assert.equal(fake.maxUnacked, 3);
    } finally { await a.stop(); }
  });

  test("AMQP-17 large bodies are split by frame-max both ways and reassembled", async () => {
    const a = mk(fake); await a.start();
    try {
      let got = null;
      await a.subscribe("blob.put", { group: "b", mode: "queue", onMessage: async m => { got = m.value; } });
      const body = Buffer.alloc(50000); for (let i = 0; i < body.length; i++) body[i] = i % 251;
      const n = fake.published.length;
      await a.publish("blob.put", body, { id: "big" });
      const m = fake.published[n];
      assert.deepEqual(m.frames, [...Array(6).fill(8184), 50000 - 6 * 8184], "body frames of frame-max - 8 bytes (frame-max 8192)");
      await waitFor(() => got, 2000, "delivery");
      assert.ok(got.equals(body));
      assert.deepEqual(fake.violations, []);
    } finally { await a.stop(); }
  });

  test("AMQP-18 an inbound body above maxMessageBytes is never buffered: it is dropped and nacked to the DLQ", async () => {
    const { lines, logger } = capture();
    const a = mk(fake, { maxMessageBytes: 1000 }, logger), pub = mk(fake);
    await Promise.all([a.start(), pub.start()]);
    let calls = 0;
    try {
      await a.subscribe("blob.small", { group: "s", mode: "queue", onMessage: async () => { calls++; } });
      await pub.publish("blob.small", Buffer.alloc(5000), { id: "too-big" });
      await waitFor(() => fake.queues.get("trellis.q.s.blob.small.dlq").messages.length === 1, 2000, "dead letter");
      assert.equal(calls, 0);
      assert.ok(lines.some(l => /larger than maxMessageBytes/.test(l)));
      await assert.rejects(a.publish("blob.small", Buffer.alloc(2000), { id: "x" }), /maxMessageBytes/);
    } finally { await Promise.all([a.stop(), pub.stop()]); }
  });

  test("AMQP-19 connection.blocked pauses publishes until connection.unblocked", async () => {
    const a = mk(fake); await a.start();
    try {
      fake.block("memory alarm");
      await waitFor(() => a.health().detail.blocked, 1000, "blocked");
      assert.equal(a.health().ok, false);
      let settled = false;
      const p = a.publish("t.blocked", Buffer.from("{}"), { id: "blk" }).then(() => { settled = true; });
      await sleep(250);
      assert.equal(settled, false); assert.equal(fake.publishesWhileBlocked, 0, "nothing was sent while blocked");
      fake.unblock();
      await p; assert.equal(settled, true); assert.equal(a.health().ok, true);
    } finally { fake.unblock(); await a.stop(); }
  });

  test("AMQP-20 the broker cancels the consumer (queue deleted): re-declare and re-consume, exactly one consumer", async () => {
    const a = mk(fake); await a.start();
    const got = [];
    try {
      await a.subscribe("doc.saved", { group: "idx", mode: "queue", onMessage: async m => { got.push(m.id); } });
      const qn = "trellis.q.idx.doc.saved";
      assert.equal(fake.deleteQueue(qn), 1);
      await waitFor(() => live(fake, qn) === 1, 3000, "re-consume");
      await sleep(100); assert.equal(live(fake, qn), 1, "no duplicate consumer");
      await a.publish("doc.saved", Buffer.from("{}"), { id: "after-cancel" });
      await waitFor(() => got.includes("after-cancel"), 2000, "delivery");
    } finally { await a.stop(); }
  });

  test("AMQP-21 a broker channel.close on the publish channel rejects its pending publish and reopens the channel", async () => {
    const a = mk(fake, { confirmTimeoutMs: 5000 }); await a.start();
    try {
      fake.confirmMode = "hold";
      const p = a.publish("t.c", Buffer.from("{}"), { id: "c1" });
      await waitFor(() => fake.published.some(m => m.props.messageId === "c1"), 1000, "publish sent");
      fake.closeChannelsOf(406, "PRECONDITION_FAILED - test");
      await assert.rejects(p, e => e.code === 406 && /PRECONDITION_FAILED/.test(e.message));
      fake.confirmMode = null;
      await waitFor(() => a.health().ok, 2000, "publish channel back");
      await a.publish("t.c", Buffer.from("{}"), { id: "c2" });
    } finally { fake.confirmMode = null; await a.stop(); }
  });

  test("AMQP-22 heartbeats: the client sends them, and a silent broker is detected as dead and replaced by a reconnect", async () => {
    const hb = await startFakeAmqp({ heartbeat: 1 });
    const { lines, logger } = capture();
    const a = mk(hb, {}, logger); await a.start();
    const got = [];
    try {
      await a.subscribe("hb.test", { group: "h", mode: "queue", onMessage: async m => { got.push(m.id); } });
      await sleep(1300);
      assert.ok(hb.heartbeatsReceived >= 1, "client heartbeats while idle");
      const n = hb.connections;
      hb.freeze(); // the broker stops reading and writing; the socket stays open
      const t0 = Date.now();
      await waitFor(() => hb.connections > n && a.health().ok, 6000, "reconnect after dead peer");
      assert.ok(Date.now() - t0 >= 1500, "not before two silent heartbeat intervals");
      assert.ok(lines.some(l => /peer is dead/.test(l)));
      await waitFor(() => live(hb, "trellis.q.h.hb.test") === 1, 2000, "re-subscribed");
      await a.publish("hb.test", Buffer.from("{}"), { id: "after-hb" });
      await waitFor(() => got.includes("after-hb"), 2000, "delivery");
    } finally { await a.stop(); await hb.close(); }
  });

  test("AMQP-23 broker restart that loses all topology: reconnect re-declares exchanges, queues and bindings and re-subscribes once", async () => {
    const r = await startFakeAmqp({});
    const a = mk(r); await a.start();
    const got = [];
    try {
      await a.subscribe("task.moved", { group: "m", mode: "queue", concurrency: 2, onMessage: async m => { got.push(m.id); } });
      await a.subscribe("task.moved", { mode: "broadcast", onMessage: async m => { got.push("b:" + m.id); } });
      for (let i = 0; i < 2; i++) {
        await r.restart({ wipe: true });
        assert.equal(r.queues.size, 0);
        await waitFor(() => a.health().ok && live(r, "trellis.q.m.task.moved") === 1, 4000, "re-declare + re-subscribe");
      }
      assert.ok(r.exchanges.get("trellis") && r.exchanges.get("trellis.dlx"));
      assert.ok(r.bindings.some(b => b.queue === "trellis.q.m.task.moved" && b.routingKey === "task.moved"));
      await sleep(100);
      assert.equal(live(r, "trellis.q.m.task.moved"), 1, "exactly one consumer after two restarts");
      assert.equal([...r.queues.values()].filter(q => q.name.startsWith("amq.gen-") && q.consumers.length === 1).length, 1, "one broadcast queue");
      await a.publish("task.moved", Buffer.from("{}"), { id: "post-restart" });
      await waitFor(() => got.includes("post-restart") && got.includes("b:post-restart"), 2000, "deliveries");
      assert.equal(a.health().detail.reconnects, 2);
    } finally { await a.stop(); await r.close(); }
  });

  test("AMQP-24 malformed or hostile frames from the broker close the connection with the right reply code, then it recovers", async () => {
    const m = await startFakeAmqp({ channelMax: 64, frameMax: 8192 });
    const a = mk(m); await a.start();
    const got = [];
    try {
      await a.subscribe("x.y", { group: "z", mode: "queue", onMessage: async msg => { got.push(msg.id); } });
      const subCh = () => m.methods("basic.consume").pop().ch;
      const endBad = (() => { const f = fakeMethod(0, 10, 61); f[f.length - 1] = 0; return f; })();
      const cases = [
        ["unknown frame type", () => fakeFrame(9, 0, Buffer.alloc(0)), 501],
        ["bad frame-end", () => endBad, 501],
        ["frame above frame-max", () => fakeFrame(1, 0, Buffer.alloc(9000)), 501],
        ["huge size field", () => Buffer.from([3, 0, 1, 0x7f, 0xff, 0xff, 0xff]), 501],
        ["frame on a channel that is not open", () => fakeMethod(33, 20, 41), 504],
        ["frame above channel-max", () => fakeMethod(500, 20, 41), 504],
        ["content header without a method", () => fakeFrame(2, subCh(), W().short(60).short(0).ll(1).short(0).buf()), 505],
        ["body without a header", () => fakeFrame(3, subCh(), Buffer.from("x")), 505],
        ["body longer than announced", () => Buffer.concat([fakeMethod(subCh(), 60, 60, W().sstr("t").ll(1).oct(0).sstr("trellis").sstr("x.y").buf()), fakeFrame(2, subCh(), W().short(60).short(0).ll(2).short(0).buf()), fakeFrame(3, subCh(), Buffer.from("12345"))]), 505],
        ["unknown method", () => fakeMethod(0, 99, 1), 540],
        ["truncated arguments", () => fakeMethod(0, 10, 60, Buffer.from([5, 0x41])), 502],
        ["connection method on a channel", () => fakeMethod(subCh(), 10, 60, W().sstr("x").buf()), 503],
        ["channel method on channel 0", () => fakeMethod(0, 20, 41), 503],
        ["second connection.start", () => fakeMethod(0, 10, 10, W().oct(0).oct(9).table({}).lstr("PLAIN").lstr("en_US").buf()), 503],
        ["heartbeat on a channel", () => fakeFrame(8, 1, Buffer.alloc(0)), 501],
      ];
      for (const [name, bytes, code] of cases) {
        const n = m.connections, k = m.methods("connection.close").length;
        m.inject(bytes());
        await waitFor(() => m.methods("connection.close").length > k, 2000, name + ": connection.close from the client");
        assert.equal(m.methods("connection.close")[k].args.replyCode, code, name);
        await waitFor(() => m.connections > n && a.health().ok && live(m, "trellis.q.z.x.y") === 1, 3000, name + ": recovery");
      }
      await a.publish("x.y", Buffer.from("{}"), { id: "still-works" });
      await waitFor(() => got.includes("still-works"), 2000, "delivery after the bad frames");
      assert.equal(live(m, "trellis.q.z.x.y"), 1);
    } finally { await a.stop(); await m.close(); }
  });

  test("AMQP-25 stop() cancels consumers, waits for in-flight handlers, acks them and closes channels and the connection", async () => {
    const a = mk(fake, { stopTimeoutMs: 3000 }); await a.start();
    let release; let finished = false; let started = false;
    await a.subscribe("slow.job", { group: "slow", mode: "queue", onMessage: async () => { started = true; await new Promise(r => { release = r; }); finished = true; } });
    await a.publish("slow.job", Buffer.from("{}"), { id: "s1" });
    await waitFor(() => started, 2000, "handler start");
    const q = fake.queues.get("trellis.q.slow.slow.job");
    const closes = fake.methods("connection.close").length, acks = fake.methods("basic.ack").length;
    const stopping = a.stop();
    await waitFor(() => fake.methods("basic.cancel").some(f => f.args.consumerTag.startsWith("trellis.")), 1000, "basic.cancel");
    await sleep(50);
    assert.equal(fake.methods("connection.close").length, closes, "connection still open while the handler runs");
    release(); await stopping;
    assert.equal(finished, true);
    assert.equal(fake.methods("basic.ack").length, acks + 1, "the in-flight message was acked before closing");
    assert.equal(q.messages.length, 0);
    assert.equal(fake.methods("connection.close").pop().args.replyCode, 200);
    assert.ok(fake.methods("channel.close").length > 0);
    assert.equal(a.health().detail.state, "stopped");
  });

  test("AMQP-26 subscribe validation; a topology the broker refuses fails start() without a retry loop", async () => {
    const a = mk(fake);
    await assert.rejects(a.subscribe("t", { group: "g", onMessage: async () => {} }), /start\(\)/);
    await a.start();
    try {
      await assert.rejects(a.subscribe("t.#", { group: "g", onMessage: async () => {} }), /bad topic/);
      await assert.rejects(a.subscribe("t", { group: "g", mode: "stream", onMessage: async () => {} }), /mode/);
      await assert.rejects(a.subscribe("t", { mode: "queue", onMessage: async () => {} }), /bad group/);
      await assert.rejects(a.subscribe("t", { group: "g", concurrency: 0, onMessage: async () => {} }), /concurrency/);
      await assert.rejects(a.subscribe("t", { group: "g" }), /onMessage/);
    } finally { await a.stop(); }
    const x = await startFakeAmqp({});
    x.exchanges.set("trellis", { type: "direct", durable: true });
    const b = mk(x); const n0 = x.connections;
    await assert.rejects(b.start(), e => e.code === 406);
    assert.equal(x.connections - n0, 1, "a 406 is not retried");
    await x.close();
  });
});

let haveOpenssl = true; try { execFileSync("openssl", ["version"], { stdio: "ignore" }); } catch { haveOpenssl = false; }
function makeCerts() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-amqp-ca-"));
  const run = a => execFileSync("openssl", a, { cwd: d, stdio: "ignore" });
  run(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-days", "2", "-subj", "/CN=Trellis AMQP Test CA"]);
  const leaf = (name, cn, ext) => {
    run(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", name + ".key", "-out", name + ".csr", "-subj", "/CN=" + cn]);
    fs.writeFileSync(path.join(d, name + ".cnf"), ext);
    run(["x509", "-req", "-in", name + ".csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-out", name + ".crt", "-days", "2", "-extfile", name + ".cnf"]);
  };
  leaf("srv", "amqp.test", "subjectAltName=DNS:amqp.test,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n");
  leaf("cli", "trellis-bus", "basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n");
  const r = f => fs.readFileSync(path.join(d, f));
  const out = { ca: r("ca.crt"), key: r("srv.key"), cert: r("srv.crt"), cliKey: r("cli.key"), cliCert: r("cli.crt") };
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}

describe("AMQP over TLS", { skip: !haveOpenssl && "openssl is not installed" }, () => {
  let certs, t, plain; // t asks every client for a certificate; plain asks for none
  before(async () => { certs = makeCerts(); const own = { key: certs.key, cert: certs.cert }; t = await startFakeAmqp({ tls: Object.assign({ ca: certs.ca }, own) }); plain = await startFakeAmqp({ tls: own }); });
  after(async () => { for (const b of [t, plain]) if (b) await b.close(); });

  test("AMQP-27 amqps:// verifies the broker certificate by default; a CA override makes it trusted", async () => {
    const bad = amqp.create(Object.assign({ url: plain.url() }, FAST, { startTimeoutMs: 300 }));
    await assert.rejects(bad.start(), e => /certificate|self.signed|unable.to.verify/i.test(String(e.message) + String(e.cause && e.cause.code)));
    const a = amqp.create(Object.assign({ url: plain.url(), tls: { ca: certs.ca } }, FAST));
    await a.start();
    try { await a.publish("tls.ok", Buffer.from("{}"), { id: "t1" }); assert.ok(plain.published.some(m => m.props.messageId === "t1")); } finally { await a.stop(); }
  });

  test("AMQP-28 SASL EXTERNAL authenticates with the TLS client certificate", async () => {
    const n = t.startOks.length;
    const a = amqp.create(Object.assign({ url: `amqps://127.0.0.1:${t.port}`, tls: { ca: certs.ca, cert: certs.cliCert, key: certs.cliKey } }, FAST));
    await a.start();
    try {
      assert.equal(t.startOks[n].mechanism, "EXTERNAL"); assert.equal(t.startOks[n].response.length, 0);
      assert.equal(a.health().ok, true);
    } finally { await a.stop(); }
  });
});
