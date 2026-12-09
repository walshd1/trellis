"use strict";
/** Kafka bus adapter (src/bus/kafka.js) against the fake broker in fixtures/fake-kafka.js (local sockets, 127.0.0.1).
 *  Known vectors:
 *   - CRC-32C: "123456789" -> 0xE3069283 (the Castagnoli check value) and the RFC 3720 appendix B.4 vectors.
 *   - murmur2: the Java client's UtilsTest.testMurmur2 cases ("21" -> -973932308, "foobar" -> -790332482, ...); the
 *     partition is (murmur2(utf8 key) & 0x7fffffff) % partitions as in the Java DefaultPartitioner / BuiltInPartitioner.
 *   - SCRAM-SHA-256: the RFC 7677 section 3 example (the SHA-256 counterpart of RFC 5802's SHA-1 example). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const kafka = require("../src/bus/kafka");
const codec = require("../src/bus/kafka-codec");
const proto = require("../src/bus/kafka-protocol");
const { scramClient } = require("../src/bus/kafka-sasl");
const { Connection, checkTransportPolicy, isLoopback } = require("../src/bus/kafka-conn");
const { FakeKafka } = require("./fixtures/fake-kafka");

const FAST = { commitIntervalMs: 40, heartbeatIntervalMs: 80, sessionTimeoutMs: 3000, rebalanceTimeoutMs: 4000, fetchMaxWaitMs: 80, retryBackoffMs: 20, maxRetryBackoffMs: 200, reconnectBackoffMs: 20, reconnectBackoffMaxMs: 200, requestTimeoutMs: 4000, subscribeTimeoutMs: 15000, shutdownTimeoutMs: 3000 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 8000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error("timed out waiting for " + what); await sleep(15); }
}
function capture() {
  const lines = [];
  const mk = lvl => (msg, f) => lines.push(JSON.stringify({ lvl, msg, f }));
  return { lines, logger: { debug: mk("debug"), info: mk("info"), warn: mk("warn"), error: mk("error") } };
}
async function cluster(opts = {}) { return new FakeKafka(opts).start(); }
function adapter(fk, extra = {}, logger) { return kafka.create(Object.assign({ brokers: fk.bootstrap }, FAST, extra), { logger: logger || capture().logger }); }

let haveOpenssl = true; try { execFileSync("openssl", ["version"], { stdio: "ignore" }); } catch { haveOpenssl = false; }
function makeCerts() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-kafka-ca-"));
  const run = a => execFileSync("openssl", a, { cwd: d, stdio: "ignore" });
  run(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt", "-days", "2", "-subj", "/CN=Trellis Kafka Test CA"]);
  run(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "srv.key", "-out", "srv.csr", "-subj", "/CN=kafka.test"]);
  fs.writeFileSync(path.join(d, "ext.cnf"), "subjectAltName=DNS:kafka.test,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n");
  run(["x509", "-req", "-in", "srv.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-out", "srv.crt", "-days", "2", "-extfile", "ext.cnf"]);
  const r = f => fs.readFileSync(path.join(d, f));
  const out = { ca: r("ca.crt"), key: r("srv.key"), cert: r("srv.crt") };
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}

describe("KAFKA codec", () => {
  test("KAFKA-01 CRC-32C known vectors (check value and RFC 3720 B.4)", () => {
    assert.equal(codec.crc32c(Buffer.from("123456789")), 0xe3069283);
    assert.equal(codec.crc32c(Buffer.alloc(32)), 0x8a9136aa);
    assert.equal(codec.crc32c(Buffer.alloc(32, 0xff)), 0x62a8ab43);
    assert.equal(codec.crc32c(Buffer.from([...Array(32).keys()])), 0x46dd794e);
    assert.equal(codec.crc32c(Buffer.from([...Array(32).keys()].reverse())), 0x113fdb5c);
  });

  test("KAFKA-02 zig-zag varints and varlongs (protocol guide encodings) round trip", () => {
    const w = new codec.Writer(); [0, -1, 1, 63, -64, 64, 300].forEach(v => w.varint(v));
    assert.equal(w.result().toString("hex"), "0001027e7f8001d804");
    const w2 = new codec.Writer(); const vals = [0, -1, 2147483647, -2147483648, 1e12, -1e12, Number.MAX_SAFE_INTEGER];
    vals.forEach(v => w2.varlong(v));
    const r = new codec.Reader(w2.result()); assert.deepEqual(vals.map(() => r.varlong()), vals);
    assert.throws(() => new codec.Reader(Buffer.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x01])).varint(), /varint too long/);
  });

  test("KAFKA-03 RecordBatch v2 round trip with headers, null key and gzip; layout and CRC per the spec", () => {
    const recs = [
      { key: Buffer.from("k1"), value: Buffer.from("hello"), headers: [["trellis-id", Buffer.from("m1")], ["ct", Buffer.from("json")]], timestamp: 1700000000000 },
      { key: null, value: Buffer.from("world"), headers: [["n", null]], timestamp: 1700000000005 },
    ];
    for (const compression of ["none", "gzip"]) {
      const b = codec.encodeRecordBatch({ records: recs, producerId: 7, producerEpoch: 1, baseSequence: 42, compression });
      assert.equal(b.readInt8(16), 2, "magic 2 at byte 16");
      assert.equal(b.readInt32BE(8), b.length - 12, "batchLength excludes baseOffset and itself");
      assert.equal(b.readUInt32BE(17), codec.crc32c(b, 21, b.length), "CRC-32C over attributes..end");
      assert.equal(b.readInt16BE(21) & 7, compression === "gzip" ? 1 : 0);
      assert.equal(b.readInt32BE(57), 2, "record count at byte 57 (61-byte header)");
      const [d] = codec.decodeRecordBatches(b);
      assert.equal(d.producerId, 7); assert.equal(d.baseSequence, 42); assert.equal(d.lastOffset, 1);
      assert.deepEqual(d.records.map(r => [r.offset, r.timestamp, r.key && r.key.toString(), r.value.toString()]), [[0, 1700000000000, "k1", "hello"], [1, 1700000000005, null, "world"]]);
      assert.deepEqual(d.records[0].headers.map(([k, v]) => [k, v.toString()]), [["trellis-id", "m1"], ["ct", "json"]]);
      assert.deepEqual(d.records[1].headers, [["n", null]]);
    }
    const b = codec.encodeRecordBatch({ records: recs });
    const bad = Buffer.from(b); bad[bad.length - 1] ^= 1;
    assert.throws(() => codec.decodeRecordBatches(bad), /CRC mismatch/);
    assert.equal(codec.decodeRecordBatches(Buffer.concat([b, b.subarray(0, 30)])).length, 1, "a trailing partial batch is ignored");
    const lying = Buffer.from(b); lying.writeInt32BE(1e6, 57); lying.writeUInt32BE(codec.crc32c(lying, 21, lying.length), 17);
    assert.throws(() => codec.decodeRecordBatches(lying), /bad record count/);
  });

  test("KAFKA-04 murmur2 matches the Java client's vectors; key -> partition as the DefaultPartitioner", () => {
    const cases = { "21": -973932308, foobar: -790332482, "a-little-bit-long-string": -985981536, "a-little-bit-longer-string": -1486304829, "lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8": -58897971, abc: 479470107 };
    for (const [k, v] of Object.entries(cases)) assert.equal(codec.murmur2(Buffer.from(k)), v, k);
    assert.equal(codec.partitionForKey("foobar", 10), (-790332482 & 0x7fffffff) % 10);
    assert.equal(codec.partitionForKey("21", 3), (-973932308 & 0x7fffffff) % 3);
  });

  test("KAFKA-05 consumer protocol subscription / assignment encoding and the range assignor", () => {
    assert.deepEqual(proto.decodeSubscription(proto.encodeSubscription(["a", "b"])).topics, ["a", "b"]);
    assert.deepEqual(proto.decodeAssignment(proto.encodeAssignment({ t: [0, 2], u: [1] })), { t: [0, 2], u: [1] });
    const plan = proto.rangeAssign([{ memberId: "m2", topics: ["t"] }, { memberId: "m1", topics: ["t", "u"] }], { t: 5, u: 2 });
    assert.deepEqual(plan, { m1: { t: [0, 1, 2], u: [0, 1] }, m2: { t: [3, 4] } });
  });

  test("KAFKA-06 the reader refuses malformed fields (negative lengths, oversize arrays, truncation)", () => {
    assert.throws(() => new codec.Reader(Buffer.from([0xff, 0xfe])).string(), /negative/);
    assert.throws(() => new codec.Reader(Buffer.from([0, 0, 0, 9, 1])).array(r => r.int8()), /bad array length/);
    assert.throws(() => new codec.Reader(Buffer.from([0, 5, 65])).string(), /truncated/);
    assert.throws(() => new codec.Reader(Buffer.from([0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])).int64(), /out of range/);
  });
});

describe("KAFKA transport", () => {
  test("KAFKA-07 ApiVersions negotiation: a broker without the needed versions is refused clearly", async () => {
    const fk = await cluster({ versions: { Produce: [0, 2], CreateTopics: null } });
    try {
      const a = adapter(fk);
      await assert.rejects(a.start(), e => e.code === "KAFKA_UNSUPPORTED_VERSION" && /Produce v3 \(broker 0-2\)/.test(e.message) && !/CreateTopics/.test(e.message));
    } finally { await fk.stop(); }
    const fk2 = await cluster({ versions: { CreateTopics: null } });
    try { const a = adapter(fk2); await a.start(); assert.equal(a.health().ok, true, "CreateTopics is optional"); await a.stop(); } finally { await fk2.stop(); }
  });

  test("KAFKA-08 oversize, negative-size, malformed and unexpected frames drop the connection", async () => {
    const fk = await cluster();
    try {
      const mk = () => new Connection({ host: "127.0.0.1", port: fk.nodes[0].port, maxFrameBytes: 4096, requestTimeoutMs: 2000 }).connect();
      const frame = (size, body) => { const b = Buffer.alloc(4 + body.length); b.writeInt32BE(size, 0); body.copy(b, 4); return b; };
      fk.faults.push({ api: "Metadata", action: "raw", frame: frame(1e9, Buffer.alloc(4)) });
      let c = await mk();
      await assert.rejects(c.request("Metadata", { topics: [] }), /oversize frame/); assert.equal(c.alive, false);
      fk.faults.push({ api: "Metadata", action: "raw", frame: frame(-5, Buffer.alloc(0)) });
      c = await mk(); await assert.rejects(c.request("Metadata", { topics: [] }), /malformed frame/);
      fk.faults.push({ api: "Metadata", action: "raw", frame: corr => { const b = Buffer.alloc(16); b.writeInt32BE(12, 0); b.writeInt32BE(corr, 4); b.writeInt32BE(0, 8); b.writeInt32BE(0x7fffffff, 12); return b; } });
      c = await mk(); await assert.rejects(c.request("Metadata", { topics: [] }), /bad array length|truncated/); assert.equal(c.alive, false);
      fk.faults.push({ api: "Metadata", action: "raw", frame: corr => { const b = Buffer.alloc(8); b.writeInt32BE(4, 0); b.writeInt32BE(corr + 1000, 4); return b; } });
      c = await mk(); await assert.rejects(c.request("Metadata", { topics: [] }), /unexpected correlation id/);
    } finally { await fk.stop(); }
  });

  test("KAFKA-09 plaintext or unauthenticated connections to non-loopback brokers are refused (bootstrap and advertised)", async () => {
    assert.ok(isLoopback("127.0.0.1") && isLoopback("localhost") && isLoopback("::1") && !isLoopback("10.0.0.1") && !isLoopback("kafka.example"));
    const insecure = e => e.code === "KAFKA_INSECURE";
    await assert.rejects(kafka.create({ brokers: ["kafka.example:9092"] }).start(), insecure);
    await assert.rejects(kafka.create({ brokers: "kafka.example:9093", tls: true }).start(), e => insecure(e) && /unauthenticated/.test(e.message));
    await assert.rejects(kafka.create({ brokers: ["10.1.2.3:9092"], sasl: { mechanism: "PLAIN", username: "u", password: "p" } }).start(), e => insecure(e) && /plaintext/.test(e.message));
    assert.doesNotThrow(() => checkTransportPolicy("kafka.example", { tls: {}, sasl: { mechanism: "PLAIN" } }));
    assert.doesNotThrow(() => checkTransportPolicy("kafka.example", { tls: { cert: "c", key: "k" } }), "a client certificate counts as authentication");
    assert.doesNotThrow(() => checkTransportPolicy("kafka.example", { allowPlaintext: true }));
    const fk = await cluster({ advertisedHost: "broker.example" });
    try { await assert.rejects(adapter(fk).start(), insecure, "advertised non-loopback hosts follow the same policy"); } finally { await fk.stop(); }
  });

  test("KAFKA-10 SASL PLAIN: accepted credentials work, wrong ones fail without echoing the password", async () => {
    const fk = await cluster({ sasl: { mechanisms: ["PLAIN", "SCRAM-SHA-256"], users: { alice: "plain-secret-123" } } });
    try {
      fk.createTopic("p1", 1);
      const a = adapter(fk, { sasl: { mechanism: "PLAIN", username: "alice", password: "plain-secret-123" } });
      await a.start(); await a.publish("p1", Buffer.from("x"), { key: null, id: "i1", headers: {} }); await a.stop();
      assert.ok(fk.saslAuthed.some(x => x.mechanism === "PLAIN" && x.user === "alice"));
      const cap = capture();
      const b = adapter(fk, { sasl: { mechanism: "PLAIN", username: "alice", password: "wrong-pass-456" } }, cap.logger);
      await assert.rejects(b.start(), e => e.code === "KAFKA_SASL" && /SASL_AUTHENTICATION_FAILED/.test(e.message) && !e.message.includes("wrong-pass-456") && !String(e.stack).includes("wrong-pass-456"));
      const c = adapter(fk, { sasl: { mechanism: "SCRAM-SHA-512", username: "alice", password: "x" } });
      await assert.rejects(c.start(), e => e.code === "KAFKA_SASL" && /UNSUPPORTED_SASL_MECHANISM/.test(e.message) && /PLAIN, SCRAM-SHA-256/.test(e.message));
      assert.ok(!cap.lines.join("\n").includes("wrong-pass-456"));
    } finally { await fk.stop(); }
  });

  test("KAFKA-11 SCRAM-SHA-256: RFC 7677 vector, end-to-end exchange with server signature check; SCRAM-SHA-512", async () => {
    const c = scramClient("SCRAM-SHA-256", "user", "pencil", "rOprNGfwEbeRWgbNEkqO");
    assert.equal(c.first().toString(), "n,,n=user,r=rOprNGfwEbeRWgbNEkqO");
    const sf = "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096";
    assert.equal(c.final(Buffer.from(sf)).toString(), "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,p=dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=");
    assert.equal(c.verify(Buffer.from("v=6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=")), true);
    assert.throws(() => c.verify(Buffer.from("v=AAAARBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=")), /signature mismatch/);
    const c2 = scramClient("SCRAM-SHA-256", "user", "pencil", "abc");
    assert.throws(() => c2.final(Buffer.from("r=xyz123,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096")), /bad server nonce/);
    assert.throws(() => scramClient("SCRAM-SHA-256", "u", "p", "abc").final(Buffer.from("r=abcd,s=AAAA,i=100")), /iteration count/);

    const fk = await cluster({ sasl: { mechanisms: ["SCRAM-SHA-256", "SCRAM-SHA-512"], users: { user: "pencil", bob: "s3cret-scram-512" }, scram: { salt: "W22ZaJ0SNY7soEsUEjb6gQ==", serverNonce: "%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0", iterations: 4096 } } });
    try {
      const a = adapter(fk, { sasl: { mechanism: "SCRAM-SHA-256", username: "user", password: "pencil" }, _scramNonce: "rOprNGfwEbeRWgbNEkqO" });
      await a.start(); await a.stop();
      const finals = fk.requests.filter(r => r.api === "SaslAuthenticate").map(r => r.req.authBytes.toString());
      assert.ok(finals.includes("c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,p=dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ="), "the wire exchange reproduces the RFC 7677 client-final");
      const b = adapter(fk, { sasl: { mechanism: "SCRAM-SHA-512", username: "bob", password: "s3cret-scram-512" } });
      await b.start(); await b.stop();
      assert.ok(fk.saslAuthed.some(x => x.mechanism === "SCRAM-SHA-512" && x.user === "bob"));
      await assert.rejects(adapter(fk, { sasl: { mechanism: "SCRAM-SHA-256", username: "user", password: "wrong" } }).start(), e => e.code === "KAFKA_SASL");
    } finally { await fk.stop(); }
    const fk2 = await cluster({ sasl: { mechanisms: ["SCRAM-SHA-256"], users: { user: "pencil" }, scram: { badServerSignature: true } } });
    try { await assert.rejects(adapter(fk2, { sasl: { mechanism: "SCRAM-SHA-256", username: "user", password: "pencil" } }).start(), /server signature mismatch/); } finally { await fk2.stop(); }
  });

  test("KAFKA-12 TLS: verified against the given CA; an unknown CA is refused", { skip: !haveOpenssl && "openssl is not installed" }, async () => {
    const certs = makeCerts();
    const fk = await cluster({ tls: { key: certs.key, cert: certs.cert } });
    try {
      fk.createTopic("tls1", 1);
      const a = adapter(fk, { tls: { ca: certs.ca } });
      await a.start();
      const got = [];
      const sub = await a.subscribe("tls1", { group: "g-tls", mode: "queue", onMessage: async m => { got.push(m.value.toString()); } });
      await a.publish("tls1", Buffer.from("over tls"), { key: "k", id: "t1", headers: {} });
      await waitFor(() => got.length === 1, 8000, "delivery over TLS");
      assert.deepEqual(got, ["over tls"]);
      await sub.close(); await a.stop();
      await assert.rejects(adapter(fk, { tls: true }).start(), e => e.code === "KAFKA_TLS" || /certificate/i.test(e.message));
    } finally { await fk.stop(); }
  });
});

describe("KAFKA producer", () => {
  let fk;
  before(async () => { fk = await cluster({ brokers: 2 }); });
  after(async () => { await fk.stop(); });

  test("KAFKA-13 publish: acks=-1, idempotent batch fields, id header, murmur2 key placement, null keys spread", async () => {
    fk.createTopic("prod1", 6);
    const a = adapter(fk); await a.start();
    try {
      const keys = ["21", "foobar", "abc", "user-42"];
      for (const k of keys) {
        const r = await a.publish("prod1", Buffer.from("v-" + k), { key: k, id: "id-" + k, headers: { "content-type": "application/json" } });
        assert.equal(r.partition, codec.partitionForKey(k, 6), "key " + k);
      }
      const produce = fk.requests.filter(r => r.api === "Produce");
      assert.ok(produce.every(r => r.req.acks === -1), "acks=-1");
      const recs = fk.records("prod1", codec.partitionForKey("foobar", 6)).filter(r => r.key && r.key.toString() === "foobar");
      assert.equal(recs.length, 1);
      assert.deepEqual(Object.fromEntries(recs[0].headers.map(([k, v]) => [k, v.toString()])), { "trellis-id": "id-foobar", "content-type": "application/json" });
      assert.ok(recs[0].batch.buf.readBigInt64BE(43) >= 0n, "producer id set");
      const spread = new Set();
      for (let i = 0; i < 12; i++) spread.add((await a.publish("prod1", Buffer.from("n" + i), { key: null, id: "n" + i, headers: {} })).partition);
      assert.ok(spread.size >= 4, "null keys rotate over partitions (" + [...spread] + ")");
      await assert.rejects(a.publish("bad topic!", Buffer.from("x"), { key: null, id: "x", headers: {} }), TypeError);
      await assert.rejects(a.publish("prod1", "not a buffer", { key: null, id: "x", headers: {} }), TypeError);
    } finally { await a.stop(); }
  });

  test("KAFKA-14 a lost produce answer is retried with the same sequence: no duplicate in the log", async () => {
    fk.createTopic("idem1", 1, [1]);
    const a = adapter(fk); await a.start();
    try {
      await a.publish("idem1", Buffer.from("first"), { key: "k", id: "a1", headers: {} });
      let dups = 0; fk.on("duplicate", () => dups++);
      fk.faults.push({ api: "Produce", action: "closeAfter" }); // appended, then the connection drops before the answer
      const r = await a.publish("idem1", Buffer.from("second"), { key: "k", id: "a2", headers: {} });
      assert.equal(r.offset, 1, "the retry is answered with the original offset");
      assert.equal(dups, 1, "the broker saw the retry as a duplicate");
      fk.faults.push({ api: "Produce", action: "error", code: 19 }); // NOT_ENOUGH_REPLICAS: retriable
      await a.publish("idem1", Buffer.from("third"), { key: "k", id: "a3", headers: {} });
      assert.deepEqual(fk.records("idem1", 0).map(r => r.value.toString()), ["first", "second", "third"]);
      fk.faults.push({ api: "Produce", action: "error", code: 29 }); // TOPIC_AUTHORIZATION_FAILED: not retriable
      await assert.rejects(a.publish("idem1", Buffer.from("denied"), { key: "k", id: "a4", headers: {} }), e => /TOPIC_AUTHORIZATION_FAILED/.test(e.message));
      await a.publish("idem1", Buffer.from("fourth"), { key: "k", id: "a5", headers: {} });
      assert.deepEqual(fk.records("idem1", 0).map(r => r.value.toString()), ["first", "second", "third", "fourth"], "a rejected batch does not use up its sequence");
    } finally { await a.stop(); }
  });

  test("KAFKA-15 leader move: NOT_LEADER_OR_FOLLOWER refreshes metadata and the produce lands on the new leader", async () => {
    fk.createTopic("move1", 1, [1]);
    const a = adapter(fk); await a.start();
    try {
      await a.publish("move1", Buffer.from("on-1"), { key: null, id: "m1", headers: {} });
      fk.moveLeader("move1", 0, 2);
      const before = fk.requests.filter(r => r.api === "Metadata").length;
      await a.publish("move1", Buffer.from("on-2"), { key: null, id: "m2", headers: {} });
      assert.ok(fk.requests.filter(r => r.api === "Metadata").length > before, "metadata refreshed");
      assert.ok(fk.requests.some(r => r.api === "Produce" && r.node === 2), "sent to node 2");
      assert.deepEqual(fk.records("move1", 0).map(r => r.value.toString()), ["on-1", "on-2"]);
    } finally { await a.stop(); }
  });

  test("KAFKA-16 concurrent publishes to one partition are batched in order; gzip batches round trip", async () => {
    fk.createTopic("batch1", 1);
    const a = adapter(fk, { compression: "gzip" }); await a.start();
    try {
      await Promise.all(Array.from({ length: 50 }, (_, i) => a.publish("batch1", Buffer.from(String(i)), { key: "same", id: "b" + i, headers: {} })));
      const vals = fk.records("batch1", 0).map(r => r.value.toString());
      assert.deepEqual(vals, Array.from({ length: 50 }, (_, i) => String(i)));
      const batches = new Set(fk.records("batch1", 0).map(r => r.batch));
      assert.ok(batches.size < 50, "records queued behind an in-flight batch go out together (" + batches.size + " batches)");
      assert.ok([...batches].every(b => (b.buf.readInt16BE(21) & 7) === 1), "gzip attribute");
    } finally { await a.stop(); }
  });

  test("KAFKA-17 autoCreate creates a missing topic with the given partitions", async () => {
    const a = adapter(fk, { autoCreate: { partitions: 3, replicationFactor: 1 } }); await a.start();
    try {
      await a.publish("auto1", Buffer.from("x"), { key: "k", id: "c1", headers: {} });
      const ct = fk.requests.find(r => r.api === "CreateTopics");
      assert.deepEqual([ct.req.topics[0].name, ct.req.topics[0].partitions, ct.req.topics[0].rf], ["auto1", 3, 1]);
      const b = adapter(fk); await b.start();
      await assert.rejects(b.publish("missing-topic", Buffer.from("x"), { key: null, id: "c2", headers: {} }), /UNKNOWN_TOPIC_OR_PARTITION/);
      await b.stop();
    } finally { await a.stop(); }
  });
});

describe("KAFKA consumer", () => {
  let fk;
  before(async () => { fk = await cluster({ brokers: 2 }); });
  after(async () => { await fk.stop(); });

  test("KAFKA-18 two consumers in one group split the partitions, rebalance on join and on leave, no duplicates", async () => {
    fk.createTopic("grp1", 4);
    const a = adapter(fk), b = adapter(fk);
    await a.start(); await b.start();
    const seen = { a: [], b: [] };
    const sa = await a.subscribe("grp1", { group: "workers", mode: "queue", concurrency: 2, onMessage: async m => { seen.a.push(m.id); } });
    let gen;
    fk.once("rebalanced", e => { gen = e; });
    const sb = await b.subscribe("grp1", { group: "workers", mode: "queue", concurrency: 2, onMessage: async m => { seen.b.push(m.id); } });
    await waitFor(() => gen && gen.members.length === 2, 8000, "the two-member generation");
    await waitFor(() => a.health().detail.subscriptions[0].state === "stable" && a.health().detail.subscriptions[0].partitions.length === 2, 8000, "a rebalanced");
    assert.deepEqual(b.health().detail.subscriptions[0].partitions.length, 2);
    assert.equal(a.health().detail.subscriptions[0].group, "trellis.workers");
    await waitFor(() => fk.requests.filter(r => r.api === "Heartbeat" && r.req.groupId === "trellis.workers").length >= 4, 8000, "heartbeats");
    const pub = adapter(fk); await pub.start();
    for (let i = 0; i < 40; i++) await pub.publish("grp1", Buffer.from("x"), { key: "key-" + i, id: "m" + i, headers: {} });
    await waitFor(() => seen.a.length + seen.b.length >= 40, 8000, "all 40 delivered");
    await sleep(100);
    const all = [...seen.a, ...seen.b];
    assert.equal(all.length, 40); assert.equal(new Set(all).size, 40, "each message once");
    assert.ok(seen.a.length > 0 && seen.b.length > 0, "both members consumed");
    await sb.close();
    assert.ok(fk.requests.some(r => r.api === "LeaveGroup"), "close leaves the group");
    await waitFor(() => a.health().detail.subscriptions[0].partitions.length === 4, 8000, "a takes all partitions after b left");
    await pub.publish("grp1", Buffer.from("x"), { key: "after", id: "late", headers: {} });
    await waitFor(() => seen.a.includes("late"), 8000, "a gets new messages");
    await sa.close(); await a.stop(); await b.stop(); await pub.stop();
  });

  test("KAFKA-19 commit only after the handler resolved and every earlier offset did (no gaps)", async () => {
    fk.createTopic("commit1", 1);
    const a = adapter(fk); await a.start();
    let release; const gate = new Promise(r => { release = r; });
    const done = [];
    for (let i = 0; i < 6; i++) await a.publish("commit1", Buffer.from(String(i)), { key: null, id: "c" + i, headers: {} });
    const sub = await a.subscribe("commit1", { group: "committer", mode: "queue", concurrency: 6, onMessage: async m => { if (m.id === "c0") await gate; done.push(m.id); } });
    await waitFor(() => done.length === 5, 8000, "offsets 1..5 handled");
    await sleep(300);
    const log = () => fk.commitLog.filter(c => c.group === "trellis.committer");
    assert.ok(log().every(c => c.offset === 0), "nothing past offset 0 is committed while 0 is in flight: " + JSON.stringify(log().map(c => c.offset)));
    release();
    await waitFor(() => fk.committed("trellis.committer", "commit1", 0) === 6, 8000, "commit of 6 after 0 resolved");
    await sub.close(); await a.stop();
  });

  test("KAFKA-20 a rejecting handler stops the partition and redelivers from the failed offset (attempt + 1)", async () => {
    fk.createTopic("retry1", 1);
    const cap = capture();
    const a = adapter(fk, {}, cap.logger); await a.start();
    const calls = []; let failOnce = true; let retriedAt = 0;
    const sub = await a.subscribe("retry1", { group: "retrier", mode: "log", concurrency: 1, onMessage: async m => {
      calls.push([m.id, m.attempt]);
      if (m.id === "r1" && m.attempt === 2) retriedAt = Date.now();
      if (m.id === "r1" && failOnce) { failOnce = false; throw new Error("transient"); }
    } });
    for (let i = 0; i < 3; i++) await a.publish("retry1", Buffer.from(String(i)), { key: "k", id: "r" + i, headers: {} });
    await waitFor(() => calls.some(c => c[0] === "r2"), 8000, "r2 handled");
    assert.deepEqual(calls, [["r0", 1], ["r1", 1], ["r1", 2], ["r2", 1]]);
    await waitFor(() => fk.committed("trellis.retrier", "retry1", 0) === 3, 8000, "committed to the end");
    const early = fk.commitLog.filter(c => c.group === "trellis.retrier" && c.at < retriedAt);
    assert.ok(early.every(c => c.offset <= 1), "nothing past the failed offset 1 was committed before its retry: " + JSON.stringify(early.map(c => c.offset)));
    assert.ok(cap.lines.some(l => /handler failed/.test(l)));
    await sub.close(); await a.stop();
  });

  test("KAFKA-21 log mode keeps per-key order while other keys proceed", async () => {
    fk.createTopic("log1", 1);
    const a = adapter(fk); await a.start();
    const running = new Map(); const order = []; let overlapSameKey = false, otherKeyDuringSlow = false;
    let slowActive = false;
    const sub = await a.subscribe("log1", { group: "logger", mode: "log", concurrency: 4, onMessage: async m => {
      if (running.get(m.key)) overlapSameKey = true;
      running.set(m.key, true);
      if (m.key === "B" && slowActive) otherKeyDuringSlow = true;
      if (m.key === "A") { slowActive = true; await sleep(60); slowActive = false; }
      order.push(m.key + m.value.toString());
      running.set(m.key, false);
    } });
    const msgs = [["A", 1], ["B", 1], ["A", 2], ["B", 2], ["A", 3], ["B", 3]];
    for (const [k, v] of msgs) await a.publish("log1", Buffer.from(String(v)), { key: k, id: k + v, headers: {} });
    await waitFor(() => order.length === 6, 8000, "all six");
    assert.equal(overlapSameKey, false, "never two records of one key at once");
    assert.deepEqual(order.filter(x => x[0] === "A"), ["A1", "A2", "A3"]);
    assert.deepEqual(order.filter(x => x[0] === "B"), ["B1", "B2", "B3"]);
    assert.equal(otherKeyDuringSlow, true, "key B ran while key A was busy");
    await sub.close(); await a.stop();
  });

  test("KAFKA-22 broadcast: a group per instance starting at the latest offset; every instance gets each message", async () => {
    fk.createTopic("bc1", 2);
    const pub = adapter(fk); await pub.start();
    for (let i = 0; i < 3; i++) await pub.publish("bc1", Buffer.from("old"), { key: "k" + i, id: "old" + i, headers: {} });
    const a = adapter(fk), b = adapter(fk); await a.start(); await b.start();
    const ga = [], gb = [];
    const sa = await a.subscribe("bc1", { group: "fanout", mode: "broadcast", onMessage: async m => { ga.push(m.id); } });
    const sb = await b.subscribe("bc1", { group: "fanout", mode: "broadcast", onMessage: async m => { gb.push(m.id); } });
    const groups = [a, b].map(x => x.health().detail.subscriptions[0].group);
    assert.notEqual(groups[0], groups[1]); assert.ok(groups.every(g => g.startsWith("trellis.fanout.bcast.")));
    for (let i = 0; i < 4; i++) await pub.publish("bc1", Buffer.from("new"), { key: "n" + i, id: "new" + i, headers: {} });
    await waitFor(() => ga.length === 4 && gb.length === 4, 8000, "both instances got the four new messages");
    assert.deepEqual(ga.sort(), ["new0", "new1", "new2", "new3"]); assert.deepEqual(gb.sort(), ga);
    await sa.close(); await sb.close(); await a.stop(); await b.stop(); await pub.stop();
  });

  test("KAFKA-23 rebalance: revoke waits for the in-flight handler, commits it, then rejoins (no redelivery)", async () => {
    fk.createTopic("reb1", 1);
    const a = adapter(fk), b = adapter(fk); await a.start(); await b.start();
    let release; const gate = new Promise(r => { release = r; });
    const ga = [], gb = []; let started = false;
    const sa = await a.subscribe("reb1", { group: "reb", mode: "queue", onMessage: async m => { started = true; await gate; ga.push(m.id); } });
    await a.publish("reb1", Buffer.from("x"), { key: null, id: "slow", headers: {} });
    await waitFor(() => started, 8000, "handler started");
    const events = [];
    fk.on("commit", e => { if (e.group === "trellis.reb") events.push("commit:" + fk.committed("trellis.reb", "reb1", 0)); });
    fk.on("rebalanced", e => { if (e.group === "trellis.reb") events.push("gen:" + e.members.length); });
    const pb = b.subscribe("reb1", { group: "reb", mode: "queue", onMessage: async m => { gb.push(m.id); } });
    await sleep(300);
    assert.ok(!events.includes("gen:2"), "the rebalance waits while the handler runs");
    release();
    const sb = await pb;
    await waitFor(() => events.includes("gen:2"), 8000, "two-member generation");
    assert.ok(events.indexOf("commit:1") >= 0 && events.indexOf("commit:1") < events.indexOf("gen:2"), "committed before the new generation: " + events.join(","));
    await sleep(300);
    assert.deepEqual(ga, ["slow"]); assert.deepEqual(gb, [], "not redelivered to the new owner");
    await sa.close(); await sb.close(); await a.stop(); await b.stop();
  });

  test("KAFKA-24 resume from the committed offset; fetch survives a leader move", async () => {
    fk.createTopic("resume1", 1, [1]);
    const pub = adapter(fk); await pub.start();
    const a = adapter(fk); await a.start();
    const got = [];
    let sub = await a.subscribe("resume1", { group: "resumer", mode: "queue", onMessage: async m => { got.push(m.id); } });
    await pub.publish("resume1", Buffer.from("1"), { key: null, id: "x1", headers: {} });
    await waitFor(() => got.length === 1, 8000, "x1");
    await sub.close();
    await pub.publish("resume1", Buffer.from("2"), { key: null, id: "x2", headers: {} });
    sub = await a.subscribe("resume1", { group: "resumer", mode: "queue", onMessage: async m => { got.push(m.id); } });
    await waitFor(() => got.length === 2, 8000, "x2");
    fk.moveLeader("resume1", 0, 2);
    await pub.publish("resume1", Buffer.from("3"), { key: null, id: "x3", headers: {} });
    await waitFor(() => got.length === 3, 8000, "x3 after the leader move");
    assert.deepEqual(got, ["x1", "x2", "x3"]);
    await sub.close(); await a.stop(); await pub.stop();
  });

  test("KAFKA-27 a subscription to a topic created later picks up its partitions", async () => {
    const a = adapter(fk); await a.start();
    const got = [];
    const sub = await a.subscribe("later1", { group: "later", mode: "queue", onMessage: async m => { got.push(m.id); } });
    assert.deepEqual(a.health().detail.subscriptions[0].partitions, []);
    fk.createTopic("later1", 2);
    await waitFor(() => a.health().detail.subscriptions[0].partitions.length === 2, 8000, "partitions after creation");
    await a.publish("later1", Buffer.from("x"), { key: "k", id: "L1", headers: {} });
    await waitFor(() => got.includes("L1"), 8000, "delivery");
    await sub.close(); await a.stop();
  });

  test("KAFKA-28 a member the coordinator forgot (session expired) rejoins with a new member id and keeps consuming", async () => {
    fk.createTopic("expire1", 1);
    const a = adapter(fk); await a.start();
    const got = [];
    const sub = await a.subscribe("expire1", { group: "expiry", mode: "queue", onMessage: async m => { got.push(m.id); } });
    await a.publish("expire1", Buffer.from("x"), { key: null, id: "e1", headers: {} });
    await waitFor(() => got.includes("e1"), 8000, "e1");
    await waitFor(() => fk.committed("trellis.expiry", "expire1", 0) === 1, 8000, "e1 committed");
    const g = fk.groups.get("trellis.expiry"); const [oldId] = [...g.members.keys()];
    g.members.clear(); g.state = "Empty";
    await waitFor(() => { const m = fk.groups.get("trellis.expiry").members; return m.size === 1 && !m.has(oldId); }, 8000, "rejoined as a new member");
    await a.publish("expire1", Buffer.from("x"), { key: null, id: "e2", headers: {} });
    await waitFor(() => got.includes("e2"), 8000, "e2");
    assert.deepEqual(got, ["e1", "e2"], "no redelivery of the committed message");
    await sub.close(); await a.stop();
  });

  test("KAFKA-25 credentials never reach logs, errors or health()", async () => {
    const fk2 = await cluster({ sasl: { mechanisms: ["PLAIN"], users: { svc: "Sup3r-S3cret-Pw!" } } });
    try {
      fk2.createTopic("cred1", 1);
      const cap = capture();
      const a = kafka.create(Object.assign({ brokers: fk2.bootstrap, sasl: { mechanism: "PLAIN", username: "svc", password: "Sup3r-S3cret-Pw!" } }, FAST), { logger: cap.logger });
      await a.start();
      const sub = await a.subscribe("cred1", { group: "c", onMessage: async () => { throw new Error("boom"); } });
      await a.publish("cred1", Buffer.from("x"), { key: null, id: "q", headers: {} });
      await sleep(200);
      fk2.dropConnections();
      await sleep(200);
      const health = JSON.stringify(a.health());
      await sub.close(); await a.stop();
      const bad = kafka.create(Object.assign({ brokers: fk2.bootstrap, sasl: { mechanism: "PLAIN", username: "svc", password: "Wr0ng-S3cret-Pw!" } }, FAST), { logger: cap.logger });
      const err = await bad.start().catch(e => e);
      const everything = cap.lines.join("\n") + health + String(err && err.stack) + JSON.stringify(err);
      assert.ok(cap.lines.length > 3, "something was logged");
      for (const s of ["Sup3r-S3cret-Pw!", "Wr0ng-S3cret-Pw!"]) assert.ok(!everything.includes(s), "password leaked: " + s);
    } finally { await fk2.stop(); }
  });

  test("KAFKA-26 health() reports state; stop() is clean; contract validation", async () => {
    fk.createTopic("health1", 1);
    const a = adapter(fk);
    assert.equal(a.health().ok, false, "not started");
    await a.start();
    const h = a.health(); assert.equal(h.ok, true); assert.equal(h.detail.brokers, 2); assert.ok(h.detail.producerId >= 0);
    await assert.rejects(a.subscribe("health1", { group: "g", mode: "fanout", onMessage: async () => {} }), TypeError);
    await assert.rejects(a.subscribe("health1", { group: "bad group", onMessage: async () => {} }), TypeError);
    const sub = await a.subscribe("health1", { group: "hg", mode: "queue", onMessage: async () => {} });
    assert.equal(a.health().detail.subscriptions[0].state, "stable");
    await sub.close();
    await a.stop();
    assert.equal(a.health().ok, false);
    await assert.rejects(a.publish("health1", Buffer.from("x"), { key: null, id: "z", headers: {} }), /not started/);
  });
});
