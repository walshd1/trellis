"use strict";
/* The message bus core (src/bus/index.js, src/bus/topics.js, src/bus/config.js, src/bus/memory.js; docs/OPERATIONS.md
   "Message bus"; docs/SECURITY-MODEL.md §5i). The broker modes run against the in-process adapter (src/bus/memory.js) on a
   shared hub: several adapters on one hub stand for several processes on one broker.

   BC-01  memory: queue = one delivery per group (in turn), broadcast = every subscriber, log = every group in order;
          publish resolves after delivery; job() returns the handler's result and passes its error on; no handler → error
   BC-02  memory: unknown topics and payloads that fail the topic's schema are refused before any handler; ids dedup;
          a failing handler is retried in the background, then dead-lettered to "<topic>.dlq"
   BC-03  broker: the envelope is signed, sealed topics are unreadable on the wire, delivery reaches the handler
   BC-04  broker: tampered bytes, a wrong key, a stale or future message, an oversized one, a topic mismatch, a broken
          envelope and a payload outside the schema are refused (counted by reason) and the handler never runs; a log
          topic accepts old messages (replays)
   BC-05  broker: the previous key (TRELLIS_BUS_KEY_PREVIOUS) is still accepted; a redelivered id is dropped
   BC-06  broker: retries with back-off, then the dead-letter topic; the adapter's attempt count is honoured; broadcasts
          are never dead-lettered
   BC-07  hybrid: queue and broadcast topics go to the amqp adapter, log topics to kafka; broadcast reaches every instance
   BC-08  a broker that is down at start: start() resolves, publish() resolves (outbox), delivery once it is back; health
   BC-09  settings: defaults, required key, TLS rules (loopback, lab flag), SASL, _FILE secrets, nothing echoed
   BC-10  a missing adapter module is a clear start-up error; the catalogue's modes and dead-letter topics
   BC-11  the real adapters' semantics: on RabbitMQ the last failed attempt refuses the message (the broker dead-letters
          it); a message that arrives while the bus stops is let go only after the adapter closed; an object health
          detail; the settings map onto both adapters' option names
   BC-13  a topic is published by its own roles only (src/bus/topics.js `from`): a server cannot announce a map change, a
          proxy or a control node cannot queue an e-mail, in memory mode too; the source publishes each topic from there
   BC-12  the bus core names no adapter kind: each adapter module gives its options (optionsFrom), the health fields it
          shows (healthKeys) and whether its broker dead-letters (brokerDeadLetters); config.js adapterKinds lists the
          adapters of each TRELLIS_BUS value */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { createBus, deriveKeys, SIG_HEADER } = require("../src/bus");
const M = require("../src/bus/memory");
const T = require("../src/bus/topics");
const { busConfig, busSecrets } = require("../src/bus/config");
const { loadConfig } = require("../src/config");

const KEY = "bus-test-key-0123456789abcdefghijklmnop";
const KEY2 = "another-bus-key-0123456789abcdefghijklmn";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trellis-bus-"));
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(5); } return false; }
const EMAIL = { to: "someone@example.com", subject: "Reminder: secret plans", text: "the body" };
const NS = "a".repeat(64);

/** A broker-mode bus on hub (kind amqp unless given), with fast retries. */
function brokerBus(hub, over = {}, opts = {}) {
  const mod = { create: () => M.create({ hub }) };
  return createBus(Object.assign({ kind: "amqp", key: KEY, retryBaseMs: 2, retryMaxMs: 5, retryAttempts: 3 }, over), Object.assign({ adapters: { amqp: mod, kafka: mod }, dataDir: tmp(), also: ["control"] }, opts)); // a control node in the same process (map-changed is its topic)
}
/** A raw listener on the hub: every message of topic as bytes. */
async function tap(hub, topic, mode = "queue") {
  const got = []; const a = M.create({ hub }); await a.start();
  await a.subscribe(topic, { group: "tap-" + crypto.randomUUID(), mode, onMessage: async m => { got.push(m); } });
  return got;
}
/** Sign arbitrary envelope bytes with key (a forger who has the key, or not). */
function signed(env, key = KEY) {
  const value = Buffer.from(JSON.stringify(env));
  return { value, headers: { [SIG_HEADER]: "v1=" + crypto.createHmac("sha256", deriveKeys(key).mac).update(value).digest("hex") } };
}

describe("BC-01/02 memory mode (the default): today's in-process semantics", () => {
  test("BC-01 queue, broadcast and log delivery; publish resolves after delivery; job returns the handler's answer", async () => {
    const bus = createBus({ kind: "memory" }, { also: ["control"] }); await bus.start();
    const seen = [];
    await bus.subscribe("trellis.job.email", { group: "a", handler: async m => { seen.push("a1:" + m.payload.to); } });
    await bus.subscribe("trellis.job.email", { group: "a", handler: async m => { seen.push("a2:" + m.payload.to); } });
    await bus.subscribe("trellis.job.email", { group: "b", handler: async m => { seen.push("b:" + m.payload.to); } });
    await bus.publish("trellis.job.email", Object.assign({}, EMAIL, { to: "x@e.org" }));
    await bus.publish("trellis.job.email", Object.assign({}, EMAIL, { to: "y@e.org" }));
    assert.deepEqual(seen.sort(), ["a1:x@e.org", "a2:y@e.org", "b:x@e.org", "b:y@e.org"], "one per group, in turn, delivered before publish resolved");
    const bc = [];
    for (const g of ["p1", "p2"]) await bus.subscribe("trellis.cluster.map-changed", { group: g, handler: m => { bc.push(g + ":" + m.payload.version); } });
    await bus.publish("trellis.cluster.map-changed", { version: 4 });
    assert.deepEqual(bc.sort(), ["p1:4", "p2:4"]);
    const log = [];
    await bus.subscribe("trellis.event.library-changed", { group: "l", handler: m => { log.push(m.payload.seq); } });
    for (let i = 1; i <= 5; i++) await bus.publish("trellis.event.library-changed", { ns: NS, seq: i, kind: "mutate", at: 1 }, { key: NS });
    assert.deepEqual(log, [1, 2, 3, 4, 5], "in order");
    // job(): the handler's own result comes back; its error is passed on (no bus retries: the caller keeps its own)
    const b2 = createBus({ kind: "memory" });
    await b2.subscribe("trellis.job.webhook", { group: "j", handler: async m => (m.payload.url.includes("fail") ? Promise.reject(Object.assign(new Error("nope"), { status: 500 })) : { ok: true, status: 200 }) });
    const job = { url: "https://example.com/hook", secret: "s", event: "task.created", deliveryId: "d1", body: "{}" };
    assert.deepEqual(await b2.job("trellis.job.webhook", job), { ok: true, status: 200 });
    await assert.rejects(b2.job("trellis.job.webhook", Object.assign({}, job, { url: "https://example.com/fail" })), /nope/);
    await assert.rejects(b2.job("trellis.job.push", { endpoint: "https://p.example/x", headers: {}, body: "" }), e => e.code === "bus_no_handler");
    assert.deepEqual(bus.health(), { ok: true, kind: "memory", detail: "in-process" });
  });

  test("BC-02 unknown topics and invalid payloads are refused before any handler; ids dedup; retry then dead letter", async () => {
    const bus = createBus({ kind: "memory", retryBaseMs: 1, retryMaxMs: 2, retryAttempts: 3 }); await bus.start();
    let ran = 0;
    await bus.subscribe("trellis.job.email", { group: "g", handler: () => { ran++; } });
    await assert.rejects(bus.publish("trellis.nope", {}), e => e.code === "bus_unknown_topic");
    await assert.rejects(bus.subscribe("trellis.nope", { handler: () => {} }), e => e.code === "bus_unknown_topic");
    await assert.rejects(bus.publish("trellis.job.email", Object.assign({}, EMAIL, { admin: true })), e => e.code === "bus_payload_invalid" && e.reason === "unknown_key" && !e.message.includes("true"));
    await assert.rejects(bus.publish("trellis.job.email", Object.assign({}, EMAIL, { to: "not an address" })), e => e.reason === "pattern");
    await assert.rejects(bus.publish("trellis.job.email", Object.assign({}, EMAIL, { text: "bell\u0007" })), e => e.reason === "control_char");
    await assert.rejects(bus.publish("trellis.job.email", JSON.parse('{"to":"a@b.c","subject":"s","text":"t","__proto__":{"x":1}}')), e => e.reason === "prototype_key");
    assert.equal(ran, 0, "no handler ran");
    assert.equal(await bus.emit("trellis.job.email", { nope: 1 }), false, "emit never rejects");
    assert.equal(bus.stats().bus_dropped_total["trellis.job.email"], 1);
    await bus.publish("trellis.job.email", EMAIL, { id: "same" }); await bus.publish("trellis.job.email", EMAIL, { id: "same" });
    assert.equal(ran, 1, "the second delivery of an id is dropped");
    const dead = []; let tries = 0;
    await bus.subscribe("trellis.event.connect", { group: "c", handler: () => { tries++; throw new Error("down"); } });
    await bus.subscribe("trellis.event.connect.dlq", { group: "ops", handler: m => { dead.push(m.payload); } });
    await bus.publish("trellis.event.connect", { event: "connect.call", ns: NS, at: 1 });
    assert.ok(await until(() => dead.length === 1));
    assert.equal(tries, 3); assert.equal(dead[0].topic, "trellis.event.connect"); assert.equal(dead[0].attempts, 3); assert.equal(dead[0].error, "Error");
    assert.equal(dead[0].payload.event, "connect.call");
    await bus.stop();
  });
});

describe("BC-03..08 broker modes (the in-process adapter as the broker)", () => {
  test("BC-03 signed envelope, sealed payloads, delivery", async () => {
    const hub = M.createHub();
    const raw = await tap(hub, "trellis.job.email");
    const rawLog = await tap(hub, "trellis.event.library-changed", "log");
    const bus = brokerBus(hub); await bus.start();
    const got = [];
    await bus.subscribe("trellis.job.email", { group: "jobs", handler: m => { got.push(m); } });
    const r = await bus.publish("trellis.job.email", EMAIL, { key: "k1" });
    assert.ok(await until(() => got.length === 1));
    assert.deepEqual(got[0].payload, EMAIL); assert.equal(got[0].id, r.id); assert.equal(got[0].key, "k1"); assert.equal(got[0].attempt, 1);
    assert.ok(await until(() => raw.length === 1));
    const wire = raw[0].value.toString();
    assert.match(raw[0].headers[SIG_HEADER], /^v1=[a-f0-9]{64}$/);
    assert.ok(!wire.includes("someone@example.com") && !wire.includes("secret plans"), "a sealed topic is unreadable on the wire");
    const env = JSON.parse(wire); assert.equal(env.v, 1); assert.equal(env.topic, "trellis.job.email"); assert.ok(env.sealed && !("payload" in env));
    await bus.publish("trellis.event.library-changed", { ns: NS, seq: 1, kind: "mutate", at: 5 }, { key: NS });
    assert.ok(await until(() => rawLog.length === 1));
    assert.equal(JSON.parse(rawLog[0].value).payload.kind, "mutate", "events stay readable (ids and kinds only)");
    assert.equal(rawLog[0].key, NS);
    await bus.stop();
  });

  test("BC-13 only a topic's own roles publish it", async () => {
    const mail = ["trellis.job.email", EMAIL], map = ["trellis.cluster.map-changed", { version: 1 }];
    for (const [role, also, can, cannot] of [["server", [], mail, map], ["control", [], map, mail], ["proxy", [], null, map], ["proxy", [], null, mail], ["proxy", ["control"], map, mail]]) {
      const hub = M.createHub(); const bus = brokerBus(hub, {}, { role, also }); await bus.start();
      await assert.rejects(bus.publish(...cannot), { code: "bus_wrong_sender" }); assert.equal(await bus.emit(...cannot), false);
      await assert.rejects(bus.job(...cannot), { code: "bus_wrong_sender" });
      if (can) { const got = await tap(hub, can[0], T.topic(can[0]).mode); await bus.publish(...can); assert.ok(await until(() => got.length === 1)); assert.ok(T.topic(can[0]).from.includes(JSON.parse(got[0].value).from)); }
      await bus.stop();
    }
    const m = createBus({ kind: "memory" }); await m.start(); await assert.rejects(m.publish(...map), { code: "bus_wrong_sender" }); await m.stop();
    // where each topic is published in the source: the control node's only in control.js, the others never under src/cluster/
    const src = path.join(__dirname, "..", "src"), at = {};
    for (const f of fs.readdirSync(src, { recursive: true }).filter(x => x.endsWith(".js"))) for (const x of fs.readFileSync(path.join(src, f), "utf8").matchAll(/\b(?:emit|publish|job)\("(trellis\.[a-z.-]+)"/g)) (at[x[1]] || (at[x[1]] = new Set())).add(f.split(path.sep).join("/"));
    for (const t of T.TOPICS) { assert.ok(at[t.name], t.name + " is published somewhere"); for (const f of at[t.name]) assert.deepEqual(t.from, [f.startsWith("cluster/") ? "control" : "server"], f + " publishes " + t.name); }
  });
  test("BC-04 forged, tampered, stale, oversized, misdirected and malformed messages never reach the handler", async () => {
    const hub = M.createHub();
    const bus = brokerBus(hub, { maxMessageBytes: 4096 }); await bus.start();
    let ran = 0; const logRan = [];
    await bus.subscribe("trellis.cluster.map-changed", { group: "g", handler: () => { ran++; } });
    await bus.subscribe("trellis.event.audit", { group: "g", handler: m => { logRan.push(m.payload.seq); } });
    const now = Date.now();
    const good = signed({ v: 1, id: "m1", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 1 } });
    const flipped = Buffer.from(good.value); flipped[flipped.length - 3] ^= 1;
    const cases = [
      ["signature", { value: flipped, headers: good.headers }],
      ["signature", { value: good.value, headers: {} }],
      ["signature", signed({ v: 1, id: "m2", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 2 } }, KEY2)],
      ["stale", signed({ v: 1, id: "m3", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now - 25 * 3600e3, payload: { version: 3 } })],
      ["future", signed({ v: 1, id: "m4", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now + 3600e3, payload: { version: 4 } })],
      ["size", signed({ v: 1, id: "m5", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 5, op: "x".repeat(5000) } })],
      ["topic", signed({ v: 1, id: "m6", from: "server", topic: "trellis.cluster.revoke", key: null, at: now, payload: { scope: "secret" } })],
      ["sender", signed({ v: 1, id: "m12", from: "server", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 12 } })],
      ["sender", signed({ v: 1, id: "m13", from: "proxy", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 13 } })],
      ["envelope", signed({ v: 1, id: "m14", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 14 } })], // names no sender
      ["envelope", signed({ v: 2, id: "m7", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 7 } })],
      ["envelope", signed({ v: 1, id: "m8", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 8 }, extra: 1 })],
      ["schema", signed({ v: 1, id: "m9", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: -1 } })],
      ["schema", signed({ v: 1, id: "m10", from: "control", topic: "trellis.cluster.map-changed", key: null, at: now, payload: { version: 1, admin: true } })],
      ["json", (() => { const value = Buffer.from('{"v":1,"id":"m11","__proto__":{"x":1}}'); return { value, headers: { [SIG_HEADER]: "v1=" + crypto.createHmac("sha256", deriveKeys(KEY).mac).update(value).digest("hex") } }; })()],
    ];
    for (const [, m] of cases) hub.inject("trellis.cluster.map-changed", m.value, { headers: m.headers });
    assert.ok(await until(() => Object.values(bus.stats().bus_rejected_total).reduce((a, b) => a + b, 0) === cases.length), JSON.stringify(bus.stats().bus_rejected_total));
    assert.equal(ran, 0, "no handler ran");
    const want = {}; for (const [r] of cases) want[r] = (want[r] || 0) + 1;
    want.json = (want.json || 0); // the prototype key is refused by the gate's parser
    assert.deepEqual(bus.stats().bus_rejected_total, want);
    // a sealed topic whose ciphertext was swapped for another message's: refused (the id and topic are bound in)
    const hub2raw = await tap(hub, "trellis.job.email");
    await bus.publish("trellis.job.email", EMAIL, { id: "e1" });
    assert.ok(await until(() => hub2raw.length === 1));
    const env = JSON.parse(hub2raw[0].value); env.id = "e2";
    hub.inject("trellis.cluster.revoke", Buffer.alloc(0)); // noise on another topic: nobody listens
    const resealed = signed(env);
    let emails = 0; await bus.subscribe("trellis.job.email", { group: "mail", handler: () => { emails++; } });
    hub.inject("trellis.job.email", resealed.value, { headers: resealed.headers });
    assert.ok(await until(() => bus.stats().bus_rejected_total.seal === 1)); assert.equal(emails, 0, "the swapped ciphertext never reached the handler");
    // a log topic: an old message is a replay, accepted
    const old = signed({ v: 1, id: "a1", from: "server", topic: "trellis.event.audit", key: "server", at: now - 30 * 864e5, payload: { seq: 9, event: "admin.signin", actor: "admin:x", result: "ok", at: "2026-01-01T00:00:00.000Z" } });
    hub.inject("trellis.event.audit", old.value, { headers: old.headers, mode: "log" });
    assert.ok(await until(() => logRan.includes(9)));
    await bus.stop();
  });

  test("BC-05 key rotation: the previous key is still accepted, never used to send; a redelivered id is dropped", async () => {
    const hub = M.createHub();
    const oldBus = brokerBus(hub, { key: KEY2 }); await oldBus.start();
    const bus = brokerBus(hub, { key: KEY, previousKey: KEY2 }); await bus.start();
    const got = [];
    await bus.subscribe("trellis.cluster.map-changed", { group: "g", handler: m => { got.push(m.payload.version); } });
    await oldBus.publish("trellis.cluster.map-changed", { version: 1 });
    await bus.publish("trellis.cluster.map-changed", { version: 2 });
    assert.ok(await until(() => got.length === 2)); assert.deepEqual(got.sort(), [1, 2]);
    const raw = await tap(hub, "trellis.cluster.map-changed", "broadcast");
    await bus.publish("trellis.cluster.map-changed", { version: 3 }, { id: "fixed" });
    assert.ok(await until(() => raw.length === 1 && got.length === 3));
    hub.inject("trellis.cluster.map-changed", raw[0].value, { headers: raw[0].headers, id: "fixed" });
    await wait(50);
    assert.equal(got.length, 3, "a redelivery is dropped by id"); assert.equal(bus.stats().bus_duplicates_total, 1);
    await bus.stop(); await oldBus.stop();
  });

  test("BC-06 retries with back-off, then <topic>.dlq; adapter redeliveries count as attempts; broadcasts are not dead-lettered", async () => {
    const hub = M.createHub();
    const bus = brokerBus(hub, { retryAttempts: 4, kind: "kafka" }); await bus.start(); // Kafka: the bus publishes <topic>.dlq itself (RabbitMQ: BC-11)
    const times = []; const dead = [];
    await bus.subscribe("trellis.job.email", { group: "jobs", handler: () => { times.push(Date.now()); throw Object.assign(new Error("smtp said no to someone@example.com"), { code: "ECONNREFUSED" }); } });
    await bus.subscribe("trellis.job.email.dlq", { group: "ops", handler: m => { dead.push(m); } });
    await bus.publish("trellis.job.email", EMAIL, { id: "j1" });
    assert.ok(await until(() => dead.length === 1));
    assert.equal(times.length, 4);
    assert.equal(dead[0].payload.attempts, 4); assert.equal(dead[0].payload.error, "Error:ECONNREFUSED", "the error class, never its message");
    assert.deepEqual(dead[0].payload.payload, EMAIL); assert.equal(dead[0].payload.id, "j1");
    const st = bus.stats(); assert.equal(st.bus_retries_total["trellis.job.email"], 3); assert.equal(st.bus_dead_letters_total["trellis.job.email"], 1);
    // a message the broker already redelivered twice (attempt 3) gets only the attempts left
    let n = 0; await bus.subscribe("trellis.event.audit", { group: "a", handler: () => { n++; throw new Error("x"); } });
    const env = signed({ v: 1, id: "r1", from: "server", topic: "trellis.event.audit", key: null, at: Date.now(), payload: { seq: 1, event: "x", actor: "a", result: "ok", at: "2026-01-01T00:00:00Z" } });
    const a = M.create({ hub }); await a.start();
    hub.topic("trellis.event.audit").mode = "log";
    hub.put("trellis.event.audit", { id: "r1", key: null, value: env.value, headers: env.headers, attempt: 3 });
    assert.ok(await until(() => bus.stats().bus_dead_letters_total["trellis.event.audit"] === 1));
    assert.equal(n, 2);
    let b = 0; await bus.subscribe("trellis.cluster.revoke", { group: "r", handler: () => { b++; throw new Error("x"); } });
    const dlqTap = await tap(hub, "trellis.cluster.revoke.dlq");
    await bus.publish("trellis.cluster.revoke", { scope: "secret", ns: NS });
    assert.ok(await until(() => bus.stats().bus_dead_letters_total["trellis.cluster.revoke"] === 1));
    assert.equal(b, 4); await wait(30); assert.equal(dlqTap.length, 0, "broadcasts have no dead-letter topic");
    assert.equal(T.topic("trellis.cluster.revoke.dlq"), null);
    await bus.stop();
  });

  test("BC-07 hybrid: queue and broadcast on amqp, log on kafka; a broadcast reaches every instance", async () => {
    const amqpHub = M.createHub(), kafkaHub = M.createHub();
    const mods = { amqp: { create: () => M.create({ hub: amqpHub }) }, kafka: { create: () => M.create({ hub: kafkaHub }) } };
    const mk = () => createBus({ kind: "hybrid", key: KEY }, { adapters: mods, dataDir: tmp(), role: "server", also: ["control"] });
    const b1 = mk(), b2 = mk(); await b1.start(); await b2.start();
    const got = [];
    for (const [i, b] of [b1, b2].entries()) await b.subscribe("trellis.cluster.map-changed", { group: "node", handler: m => { got.push(i + ":" + m.payload.version); } });
    const jobs = [];
    for (const [i, b] of [b1, b2].entries()) await b.subscribe("trellis.job.email", { group: "jobs", handler: () => { jobs.push(i); } });
    await b1.publish("trellis.cluster.map-changed", { version: 7 });
    await b1.publish("trellis.event.library-changed", { ns: NS, seq: 1, kind: "putData", at: 1 }, { key: NS });
    for (let i = 0; i < 4; i++) await b1.publish("trellis.job.email", EMAIL);
    assert.ok(await until(() => got.length === 2 && jobs.length === 4));
    assert.deepEqual(got.sort(), ["0:7", "1:7"], "every instance");
    assert.deepEqual([...new Set(jobs)].sort(), [0, 1], "competing consumers share the queue");
    assert.equal(kafkaHub.records("trellis.event.library-changed").length, 1);
    assert.equal(amqpHub.records("trellis.event.library-changed").length, 0);
    await b1.stop(); await b2.stop();
  });

  test("BC-08 a broker down at start: start and publish resolve, delivery once it is back, health says so", async () => {
    const hub = M.createHub(); hub.setDown(true);
    const bus = brokerBus(hub);
    await bus.start();
    const got = [];
    await bus.subscribe("trellis.job.email", { group: "jobs", handler: m => { got.push(m.payload.to); } });
    const r = await bus.publish("trellis.job.email", EMAIL);
    assert.ok(r.id);
    const h = bus.health(); assert.equal(h.ok, false); assert.match(h.detail, /amqp: down/); assert.match(h.detail, /outbox: 1 pending/);
    assert.equal(bus.stats().bus_up, 0); assert.equal(bus.stats().bus_outbox_depth, 1);
    assert.deepEqual(await bus.job("trellis.job.email", EMAIL).then(x => [x.queued, x.ok]), [true, true]);
    hub.setDown(false);
    assert.ok(await until(() => got.length === 2, 5000), "delivered after the broker came back");
    assert.ok(await until(() => bus.health().ok));
    assert.equal(bus.stats().bus_outbox_depth, 0);
    await bus.stop();
  });
});

describe("BC-09/10 settings and the catalogue", () => {
  test("BC-09 settings: memory by default; brokers need a key and TLS; secrets from files; nothing echoed", () => {
    assert.equal(busConfig({}).bus.kind, "memory");
    assert.equal(loadConfig({ TRELLIS_SYNC_ALLOW_INSECURE_DEV: "1", TRELLIS_SYNC_DATA_DIR: tmp() }).bus.kind, "memory", "the server's config carries it");
    assert.throws(() => busConfig({ TRELLIS_BUS: "zeromq" }), /memory, amqp, kafka or hybrid/);
    assert.throws(() => busConfig({ TRELLIS_BUS: "amqp", TRELLIS_AMQP_URL: "amqps://h" }), /TRELLIS_BUS_KEY/);
    assert.throws(() => busConfig({ TRELLIS_BUS: "amqp", TRELLIS_BUS_KEY: "short", TRELLIS_AMQP_URL: "amqps://h" }), /32 to 512/);
    const base = { TRELLIS_BUS_KEY: KEY };
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "amqp" }, base)), /TRELLIS_AMQP_URL/);
    let err = null; try { busConfig(Object.assign({ TRELLIS_BUS: "amqp", TRELLIS_AMQP_URL: "amqp://user:hunter2-secret@mq.example.com:5672/" }, base)); } catch (e) { err = e; }
    assert.match(err.message, /amqps:\/\//); assert.ok(!err.message.includes("hunter2"), "the password is never echoed");
    assert.equal(busConfig(Object.assign({ TRELLIS_BUS: "amqp", TRELLIS_AMQP_URL: "amqp://guest:guest@127.0.0.1:5672/" }, base)).bus.amqp.tls, false, "plain amqp to loopback is fine");
    assert.equal(busConfig(Object.assign({ TRELLIS_BUS: "amqp", TRELLIS_AMQP_URL: "amqp://u:p@mq.lab:5672/", TRELLIS_BUS_ALLOW_PLAINTEXT: "1" }, base)).bus.amqp.tls, false, "the lab flag");
    assert.equal(busConfig(Object.assign({ TRELLIS_BUS: "amqp", TRELLIS_AMQP_URL: "amqps://u:p@mq.example.com/vh" }, base)).bus.amqp.tls, true);
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "kafka" }, base)), /TRELLIS_KAFKA_BROKERS/);
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "k1.example.com" }, base)), /host:port/);
    assert.equal(busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "k1.example.com:9093" }, base)).bus.kafka.tls, true, "TLS off loopback by default");
    assert.equal(busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "127.0.0.1:9092" }, base)).bus.kafka.tls, false);
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "k1.example.com:9092", TRELLIS_KAFKA_TLS: "0" }, base)), /need TLS/);
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "k1:9093", TRELLIS_KAFKA_SASL_MECHANISM: "gssapi" }, base)), /plain, scram/);
    assert.throws(() => busConfig(Object.assign({ TRELLIS_BUS: "kafka", TRELLIS_KAFKA_BROKERS: "k1:9093", TRELLIS_KAFKA_SASL_MECHANISM: "plain", TRELLIS_KAFKA_SASL_USERNAME: "u" }, base)), /PASSWORD/);
    const dir = tmp(); fs.writeFileSync(path.join(dir, "key"), KEY + "\n"); fs.writeFileSync(path.join(dir, "pw"), "kafka-password-1234\n");
    const c = busConfig({ TRELLIS_BUS: "hybrid", TRELLIS_BUS_KEY_FILE: path.join(dir, "key"), TRELLIS_AMQP_URL: "amqps://u:amqp-password-99@mq.example.com/", TRELLIS_KAFKA_BROKERS: "k1.example.com:9093,k2.example.com:9093", TRELLIS_KAFKA_SASL_MECHANISM: "scram-sha-512", TRELLIS_KAFKA_SASL_USERNAME: "trellis", TRELLIS_KAFKA_SASL_PASSWORD_FILE: path.join(dir, "pw"), TRELLIS_KAFKA_CLIENT_ID: "node-1" }).bus;
    assert.equal(c.key, KEY); assert.equal(c.kafka.sasl.password, "kafka-password-1234"); assert.equal(c.kafka.brokers.length, 2); assert.equal(c.kafka.clientId, "node-1");
    const masked = busSecrets(c);
    for (const s of [KEY, "kafka-password-1234", "amqp-password-99"]) assert.ok(masked.includes(s), "the logger masks " + s.slice(0, 4));
    assert.throws(() => busConfig({ TRELLIS_BUS: "amqp", TRELLIS_BUS_KEY_FILE: path.join(dir, "missing") }), e => /cannot read the file/.test(e.message) && !e.message.includes(dir));
    assert.equal(busConfig({ TRELLIS_BUS_RETRY_ATTEMPTS: "7", TRELLIS_BUS_OUTBOX_MAX_ENTRIES: "123" }).bus.retryAttempts, 7);
  });

  test("BC-10 a missing adapter is a clear error; every topic has a mode, a schema and an adapter; dead-letter topics derive", () => {
    assert.throws(() => require("../src/bus").adapterModule("no-such-adapter", {}), e => e.code === "bus_adapter_missing" && /src\/bus\/no-such-adapter\.js/.test(e.message));
    assert.throws(() => createBus({ kind: "amqp" }, { adapters: { amqp: { create: () => M.create() } } }), /TRELLIS_BUS_KEY/);
    const names = T.TOPICS.map(t => t.name);
    for (const n of ["trellis.job.webhook", "trellis.job.push", "trellis.job.email", "trellis.cluster.map-changed", "trellis.cluster.revoke", "trellis.cluster.cache-invalidate", "trellis.event.library-changed", "trellis.event.audit", "trellis.event.connect"]) assert.ok(names.includes(n), n);
    for (const t of T.TOPICS) {
      assert.ok(T.MODES.includes(t.mode), t.name); assert.equal(t.schema.t, "obj", t.name); assert.ok(t.why, t.name);
      assert.equal(T.adapterFor(t, "hybrid"), t.mode === "log" ? "kafka" : "amqp"); assert.equal(T.adapterFor(t, "amqp"), "amqp");
      if (t.name.startsWith("trellis.job.")) assert.equal(t.sealed, true, t.name + " carries content: sealed");
      if (t.mode !== "broadcast") assert.equal(T.topic(t.name + ".dlq").mode, "queue");
    }
    assert.equal(T.topic("trellis.event.library-changed").schema.props.title, undefined, "library events carry no content field");
  });
});

/** A recording adapter: onMessage outcomes (acked / refused) per delivery, and a health detail object like RabbitMQ's. */
function recordingAdapter(log) {
  let handler = null, up = false;
  return {
    create: () => ({
      async start() { up = true; }, async stop() { up = false; log.push("stopped"); },
      async publish() {}, health: () => ({ ok: up, detail: { adapter: "x", url: "amqp://user:***@h", state: "open", reconnects: 2, subscriptions: { nested: 1 } } }),
      async subscribe(topic, o) { handler = o.onMessage; return { close: async () => {} }; },
    }),
    deliver: (m) => handler(m).then(() => { log.push("ack " + m.id); }, e => { log.push((up ? "refused " : "refused-after-close ") + m.id + " " + (e.code || "")); }),
  };
}

describe("BC-11 the real adapters' semantics", () => {
  let keep; before(() => { keep = setInterval(() => {}, 1000); }); after(() => clearInterval(keep)); // back-off timers are unref'd
  test("RabbitMQ: the last failed attempt refuses the message (the broker dead-letters it); no <topic>.dlq publish", async () => {
    const log = []; const ra = recordingAdapter(log);
    // the fake speaks for the RabbitMQ adapter: it carries that module's own declarations (dead letters, health fields)
    const real = require("../src/bus/amqp");
    assert.equal(real.brokerDeadLetters, true); assert.equal(require("../src/bus/kafka").brokerDeadLetters, false);
    const mod = { create: ra.create, brokerDeadLetters: real.brokerDeadLetters, healthKeys: real.healthKeys };
    const bus = createBus({ kind: "amqp", key: KEY, retryAttempts: 3, retryBaseMs: 1, retryMaxMs: 2 }, { adapters: { amqp: mod }, dataDir: tmp() });
    await bus.start();
    let calls = 0;
    await bus.subscribe("trellis.job.email", { group: "jobs", handler: () => { calls++; throw new Error("no"); } });
    // a properly built (signed, sealed) message: publish through a second bus on a memory hub and lift the bytes
    const hub = M.createHub(); const src = brokerBus(hub); await src.start();
    const raw = await tap(hub, "trellis.job.email");
    await src.publish("trellis.job.email", EMAIL, { id: "d1" });
    assert.ok(await until(() => raw.length === 1));
    await ra.deliver({ id: "d1", key: null, value: raw[0].value, headers: raw[0].headers, attempt: 1 });
    assert.equal(calls, 3); assert.deepEqual(log, ["refused d1 bus_dead_letter"]);
    assert.equal(bus.stats().bus_dead_letters_total["trellis.job.email"], 1);
    assert.equal(bus.outbox.pending(), 0, "nothing published to trellis.job.email.dlq");
    assert.match(bus.health().detail, /amqp: ok \(state open, reconnects 2\)/, "an object detail becomes a short line");
    assert.equal(bus.health().detail.includes("***"), false, "the URL is not shown");
    // while the bus stops, a message that arrives is held until the adapter has closed, then let go (no refusal on an open channel)
    const late = ra.deliver({ id: "d2", key: null, value: raw[0].value, headers: raw[0].headers, attempt: 1 });
    await bus.stop({ drainMs: 50 }); await late;
    assert.deepEqual(log.slice(1), ["stopped", "refused-after-close d2 bus_stopping"], "let go only after the adapter closed");
    await src.stop();
  });

  test("the bus settings map onto the adapters' own options (both adapters accept them)", () => {
    const amqpBus = createBus(busConfig({ TRELLIS_BUS: "hybrid", TRELLIS_BUS_KEY: KEY, TRELLIS_AMQP_URL: "amqp://u:p@127.0.0.1:5672", TRELLIS_KAFKA_BROKERS: "127.0.0.1:9092" }).bus, { dataDir: null });
    assert.equal(amqpBus.health().ok, false); assert.match(amqpBus.health().detail, /amqp: down.*kafka: down/);
    const k = createBus(busConfig({ TRELLIS_BUS: "kafka", TRELLIS_BUS_KEY: KEY, TRELLIS_KAFKA_BROKERS: "k1.example:9093", TRELLIS_KAFKA_SASL_MECHANISM: "scram-sha-512", TRELLIS_KAFKA_SASL_USERNAME: "u", TRELLIS_KAFKA_SASL_PASSWORD: "p" }).bus, {});
    assert.equal(k.kind, "kafka");
    const lab = createBus(busConfig({ TRELLIS_BUS: "amqp", TRELLIS_BUS_KEY: KEY, TRELLIS_AMQP_URL: "amqp://u:p@rabbit:5672", TRELLIS_BUS_ALLOW_PLAINTEXT: "1" }).bus, {});
    assert.equal(lab.kind, "amqp");
  });
});

test("BC-12 the bus core names no adapter kind: options, health fields and dead letters come from the adapter modules", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "bus", "index.js"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.deepEqual(src.match(/["'`](amqp|kafka|hybrid)["'`]/g) || [], [], "an adapter kind in the core's code");
  const { adapterKinds } = require("../src/bus/config");
  assert.deepEqual([adapterKinds("memory"), adapterKinds("amqp"), adapterKinds("kafka"), adapterKinds("hybrid")], [[], ["amqp"], ["kafka"], ["amqp", "kafka"]]);
  for (const k of ["amqp", "kafka"]) {
    const m = require("../src/bus/" + k);
    assert.equal(typeof m.optionsFrom, "function", k); assert.ok(Array.isArray(m.healthKeys), k); assert.equal(typeof m.brokerDeadLetters, "boolean", k);
  }
});
