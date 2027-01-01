"use strict";
/**
 * The message bus's topic catalogue (src/bus/index.js; docs/OPERATIONS.md "Message bus"; docs/SECURITY-MODEL.md §5i).
 * Node built-ins only. A topic that is not listed here can be neither published nor consumed: the bus refuses it (the same
 * allow-list rule as the inbound gate, src/inbound.js), and every payload is checked against its topic's schema with the
 * gate's validator before it is sent and again before a handler sees it.
 *
 * Each entry: {name, from, mode, schema, sealed, adapter, keyed, why}
 *   from     the roles whose processes may publish it ("server": a sync server or cluster node; "control": the control
 *            node). Checked before a message is sent and again, from the signed envelope, before a handler sees it.
 *   mode     "queue" (competing consumers: one delivery per group), "broadcast" (every running instance gets every
 *            message), "log" (ordered per key, durable, replayable).
 *   schema   an src/inbound.js schema (S.*): unknown keys refused, lengths and patterns bounded.
 *   sealed   the payload is encrypted (AES-256-GCM, key derived from TRELLIS_BUS_KEY) inside the signed envelope, so the
 *            broker never sees it. Jobs carry e-mail text, webhook bodies and secrets, so they are sealed; events carry
 *            ids, kinds and sequence numbers only and stay readable for operators' own consumers.
 *   adapter  the adapter that carries the topic when TRELLIS_BUS=hybrid: queue and broadcast → amqp, log → kafka.
 *   keyed    what the message key is (log topics: the partition / ordering key).
 * The dead-letter topic of each queue and log topic, "<name>.dlq", is derived (dlqOf): from the same roles (they are the consumers too), mode queue, sealed like its topic,
 * payload {topic, id, attempts, error, failedAt, payload} with the original topic's payload schema.
 *
 * API: TOPICS (frozen list), topic(name) → entry | null, dlqOf(entry) → entry, MODES, adapterFor(entry, kind).
 * Tests: test/bus-core.test.js (BC-*), test/inbound-routes.test.js IG-06 (every topic has a schema; every topic the
 * source publishes or subscribes to is listed).
 */
const { S } = require("../inbound");

const HEX64 = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_.:-]{1,200}$/;
const ns = () => S.id(HEX64, { max: 64 });
const opt = s => S.maybe(s);

const MODES = ["queue", "broadcast", "log"];

/** The catalogue (see the header). */
const TOPICS = Object.freeze([
  {
    name: "trellis.job.webhook", from: ["server"], mode: "queue", sealed: true, keyed: "the hook id",
    why: "an outgoing webhook delivery (src/push-hooks.js deliver); the consumer signs each attempt with the hook's secret",
    schema: S.obj({
      url: S.str({ max: 2048, re: /^https?:\/\/[^\s]+$/ }),
      secret: S.str({ min: 1, max: 512 }),
      event: S.str({ max: 64, re: /^[a-z0-9._-]{1,64}$/ }),
      deliveryId: S.id(ID),
      body: S.str({ max: 256 * 1024 }),
      hookId: opt(S.id(ID)),
      ns: opt(ns()),
    }, { req: ["url", "secret", "event", "deliveryId", "body"] }),
  },
  {
    name: "trellis.job.push", from: ["server"], mode: "queue", sealed: true, keyed: "the push endpoint's host",
    why: "one Web Push request, encrypted and VAPID-signed by the producing node (src/webpush.js preparePush)",
    schema: S.obj({
      endpoint: S.str({ max: 2048, re: /^https?:\/\/[^\s]+$/ }), // https is enforced when a subscription is saved
      headers: S.obj({}, { extra: S.str({ max: 2048 }), maxKeys: 16 }),
      body: S.str({ max: 16 * 1024, re: /^[A-Za-z0-9_-]*$/ }), // base64url of the aes128gcm record
      ns: opt(ns()),
    }, { req: ["endpoint", "headers", "body"] }),
  },
  {
    name: "trellis.job.email", from: ["server"], mode: "queue", sealed: true, keyed: "none",
    why: "one e-mail (reminders, digests, follow notices, account mail): SMTP or GOV.UK Notify on the consumer",
    schema: S.obj({
      to: S.str({ min: 3, max: 320, re: /^[^\s@]+@[^\s@]+$/ }),
      subject: S.str({ max: 4000 }),
      text: S.str({ max: 1024 * 1024 }),
      kind: S.str({ max: 64 }),
    }, { req: ["to", "subject", "text"] }),
  },
  {
    name: "trellis.cluster.map-changed", from: ["control"], mode: "broadcast", sealed: false, keyed: "none",
    why: "the control node committed a node-map version; proxies and nodes refresh their copy at once (the long poll stays the source of truth)",
    schema: S.obj({ version: S.int({ min: 0 }), op: opt(S.str({ max: 40, re: /^[a-z.-]{1,40}$/ })) }, { req: ["version"] }),
  },
  {
    name: "trellis.cluster.revoke", from: ["server"], mode: "broadcast", sealed: false, keyed: "the namespace",
    why: "a token, device credential or administrator session was revoked; holders of cached lookups drop them",
    schema: S.obj({
      scope: S.enumOf("secret", "device", "admin-session"),
      ns: opt(ns()),
      kind: opt(S.str({ max: 40, re: /^[a-z0-9-]{1,40}$/ })),
      id: opt(S.id(ID)),
    }, { req: ["scope"] }),
  },
  {
    name: "trellis.cluster.cache-invalidate", from: ["server"], mode: "broadcast", sealed: true, keyed: "none",
    why: "a secret was created (proxies drop a cached 'unknown' answer for its hash) or a cache must be rebuilt",
    schema: S.obj({ scope: S.enumOf("lookup", "index", "map"), h: opt(S.id(HEX64, { max: 64 })), ns: opt(ns()) }, { req: ["scope"] }),
  },
  {
    name: "trellis.event.library-changed", from: ["server"], mode: "log", sealed: false, keyed: "the namespace (sha256 of the library token; not secret)",
    why: "a library's stored data changed; ids, kinds and a sequence number only, never library content",
    schema: S.obj({
      ns: ns(),
      seq: S.int({ min: 0 }),
      kind: S.enumOf("putData", "mutate", "capture", "emailIn", "formIn", "delta"),
      by: opt(S.id(/^[A-Za-z0-9._:-]{1,80}$/, { max: 80 })),
      at: S.int({ min: 0 }),
      node: opt(S.str({ max: 32, re: /^[a-z0-9][a-z0-9-]{0,31}$/ })),
    }, { req: ["ns", "seq", "kind", "at"] }),
  },
  {
    name: "trellis.event.audit", from: ["server"], mode: "log", sealed: false, keyed: "the node id",
    why: "a line was appended to the hash-chained audit log (src/audit-log.js): its seq, hash, event, actor and result",
    schema: S.obj({
      seq: S.int({ min: 0 }),
      h: opt(S.id(HEX64, { max: 64 })),
      event: S.str({ max: 80, re: /^[A-Za-z0-9._:-]{1,80}$/ }),
      actor: S.str({ max: 120 }),
      result: S.str({ max: 16, re: /^[a-z_]{1,16}$/ }),
      at: S.str({ max: 40, re: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/ }),
      ns: opt(S.str({ max: 12, re: /^[a-f0-9]{1,12}$/ })),
      node: opt(S.str({ max: 32, re: /^[a-z0-9][a-z0-9-]{0,31}$/ })),
    }, { req: ["seq", "event", "actor", "result", "at"] }),
  },
  {
    name: "trellis.event.connect", from: ["server"], mode: "log", sealed: false, keyed: "the namespace",
    why: "a connect-endpoint call or connection change (src/connect.js audit events), without bodies or secrets",
    schema: S.obj({
      event: S.str({ max: 64, re: /^connect\.[a-z.-]{1,56}$/ }),
      ns: ns(),
      provider: opt(S.id(/^[a-z0-9][a-z0-9_-]{0,63}$/, { max: 64 })),
      operation: opt(S.id(/^[A-Za-z0-9_.-]{1,64}$/, { max: 64 })),
      connection: opt(S.id(ID)),
      status: opt(S.int({ min: 0, max: 999 })),
      result: opt(S.str({ max: 16, re: /^[a-z_]{1,16}$/ })),
      at: S.int({ min: 0 }),
    }, { req: ["event", "ns", "at"] }),
  },
].map(t => Object.freeze(Object.assign({ adapter: t.mode === "log" ? "kafka" : "amqp" }, t))));

const BY_NAME = new Map(TOPICS.map(t => [t.name, t]));
const DLQ = new Map();

/** The dead-letter topic of a queue or log topic (see the header). */
function dlqOf(t) {
  if (!DLQ.has(t.name)) {
    DLQ.set(t.name, Object.freeze({
      name: t.name + ".dlq", from: t.from, mode: "queue", sealed: t.sealed, adapter: t.adapter, keyed: t.keyed, dlqOf: t.name,
      why: "messages of " + t.name + " whose handler failed every attempt",
      schema: S.obj({ topic: S.str({ max: 120 }), id: S.id(ID), attempts: S.int({ min: 1, max: 1000 }), error: S.str({ max: 200 }), failedAt: S.int({ min: 0 }), payload: t.schema }, { req: ["topic", "id", "attempts", "error", "failedAt", "payload"] }),
    }));
  }
  return DLQ.get(t.name);
}
/** A catalogue entry (or a derived dead-letter topic) by name, or null. */
function topic(name) {
  if (typeof name !== "string") return null;
  if (BY_NAME.has(name)) return BY_NAME.get(name);
  if (name.endsWith(".dlq")) { const t = BY_NAME.get(name.slice(0, -4)); if (t && t.mode !== "broadcast") return dlqOf(t); }
  return null;
}
/** The adapter kind that carries entry t under TRELLIS_BUS=kind ("amqp" | "kafka" | "hybrid"). */
const adapterFor = (t, kind) => (kind === "hybrid" ? t.adapter : kind);

module.exports = { TOPICS, topic, dlqOf, MODES, adapterFor };
