"use strict";
/**
 * The message bus: jobs, cluster broadcasts and events between Trellis processes, over RabbitMQ, Kafka or nothing at all
 * (docs/OPERATIONS.md "Message bus"; docs/SECURITY-MODEL.md §5i; topics: src/bus/topics.js; settings: src/bus/config.js).
 * Node built-ins only: the broker adapters (src/bus/amqp*.js, src/bus/kafka*.js) speak the wire protocols themselves.
 *
 * TRELLIS_BUS=memory (the default) changes nothing: every publish is delivered in this process, in order, before
 * publish() resolves; job() calls the topic's handler directly and hands its result (or error) back, exactly as the call
 * site did before the bus. With amqp, kafka or hybrid, messages leave the process through a durable outbox
 * (src/bus/outbox.js) and come back through the adapters; the HTTP control plane (the node map's long poll, the secret
 * index feed) stays the source of truth, and the bus only shortens the time until everybody knows.
 *
 * API: createBus(config.bus, {logger, adapters?, dataDir?, nodeId?, role?, also?, clock?}) → Bus (role: what this process is,
 *   "server", "control" or "proxy"; also: the roles of other parts it runs; only a topic's own roles may publish it)
 *   start() → Promise                   load the outbox, connect the adapters (a broker that is down is retried in the
 *                                       background: start never fails because of it)
 *   stop({drainMs}) → Promise           stop taking messages, let handlers finish, send what the outbox holds for up to
 *                                       drainMs, close the adapters; the rest stays in the outbox for the next start
 *   publish(topic, payload, {key, id}) → Promise<{id}>   resolves once durably queued (outbox) or delivered (memory)
 *   emit(topic, payload, {key, id}) → Promise<boolean>   publish that never rejects (events, broadcasts: a refusal is
 *                                       logged and counted, the caller goes on)
 *   job(topic, payload, {key, id}) → Promise             memory: the handler's own result; broker: {queued: true, id}
 *   subscribe(topic, {group, handler: async msg => any, concurrency}) → Promise<{close()}>
 *   health() → {ok, kind, detail};  stats() → numbers for src/metrics.js STATS_SPECS.bus;  kind;  brokered (bool)
 *   msg = {id, topic, key, payload, attempt, publishedAt}
 *
 * ADAPTER CONTRACT (src/bus/amqp*.js, src/bus/kafka*.js, src/bus/memory.js; `adapters` lets tests inject one):
 *   module.create(opts, {logger}) → Adapter
 *   Adapter.start() → Promise; Adapter.stop() → Promise
 *   Adapter.publish(topic, value: Buffer, {key: string | null, id: string, headers: Record<string, string>}) → Promise
 *       (resolves on the broker's confirm / ack)
 *   Adapter.subscribe(topic, {group, mode: "queue" | "broadcast" | "log", concurrency, onMessage: async ({id, key, value:
 *       Buffer, headers, attempt}) => void}) → Promise<{close() → Promise}>  (ack / commit only after onMessage resolves;
 *       a rejection → redelivery with attempt + 1)
 *   Adapter.health() → {ok: boolean, detail: string | object} (an object is reduced to the scalar fields the module names
 *       in healthKeys, healthDetail)
 *   mode: queue = competing consumers, one delivery per group; broadcast = every subscriber instance gets every message
 *   (this module already gives each instance its own group); log = ordered per key, durable, replayable.
 *   Adapters move bytes only and reconnect on their own; everything below lives here.
 *   module.optionsFrom(cfg, {name, instanceId}) → opts: the bus settings in the adapter's own option names (absent: the
 *       settings under its kind). Credentials are never logged by this module; adapters mask them too.
 *   module.healthKeys: the detail fields health() may show; module.brokerDeadLetters: true when the broker dead-letters
 *       a refused message itself (RabbitMQ moves it to "<queue>.dlq"); otherwise (Kafka, memory, an injected adapter)
 *       the bus publishes "<topic>.dlq" itself. This module names no adapter kind; src/bus/config.js adapterKinds says
 *       which adapters a TRELLIS_BUS value runs.
 *
 * Envelope (broker modes): the bytes JSON {v: 1, id, from (the publishing role), topic, key, at (ms), payload} — or, for a sealed topic, {…, sealed:
 * base64url(iv | AES-256-GCM(payload JSON) | tag)} with the topic and id as additional data — and the header
 * x-trellis-sig: "v1=" + HMAC-SHA256(those bytes). Keys come from TRELLIS_BUS_KEY through HKDF (one for the MAC, one for
 * sealing); TRELLIS_BUS_KEY_PREVIOUS is still accepted while keys rotate. On receipt, in this order, before any handler:
 * size cap, signature (constant time; nothing is parsed before it passes), the gate's JSON parser (src/inbound.js
 * parseJson: depth, prototype keys, control characters), the envelope's shape, topic = the subscribed topic, from = a role that may publish it (src/bus/topics.js), age (queue
 * and broadcast: at most TRELLIS_BUS_MAX_AGE_MS old; any mode: at most 5 minutes in the future), unseal, the topic's
 * payload schema (src/inbound.js check), then the id against the subscription's recent ids (a redelivery is acknowledged
 * and dropped). A refusal is acknowledged (a forged or broken message would come back for ever), logged with the topic and
 * the reason only (never a value) and counted in trellis_bus_rejected_total{reason}.
 *
 * Retries: a handler that throws is tried again after retryBaseMs × 2^(attempt − 1) (± 20 %, at most retryMaxMs), up to
 * retryAttempts attempts in all (the adapter's redelivery count included); then queue and log messages go to
 * "<topic>.dlq" (src/bus/topics.js dlqOf) through the outbox, broadcasts are dropped; either way logged (topic, id, error
 * class) and counted in trellis_bus_dead_letters_total{topic}. While the bus stops, a waiting retry gives up without an
 * acknowledgement, so the broker redelivers it to the next consumer.
 *
 * Tests: test/bus-core.test.js (BC-*), test/bus-outbox.test.js (BO-*), test/bus-wiring.test.js (BW-*).
 */
const crypto = require("node:crypto");
const path = require("node:path");
const I = require("../inbound");
const { topic: topicOf, adapterFor, dlqOf } = require("./topics");
const { adapterKinds } = require("./config");
const { createOutbox } = require("./outbox");
const { optionalLog } = require("../log");

const SIG_HEADER = "x-trellis-sig";
const SIG_RE = /^v1=([a-f0-9]{64})$/;
const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;
const FUTURE_MS = 5 * 60 * 1000;
const S = I.S;
const ENVELOPE = S.obj({
  v: S.int({ min: 1, max: 1 }),
  id: S.id(ID_RE),
  from: S.str({ max: 20, re: /^[a-z]{1,20}$/ }),
  topic: S.str({ max: 120, re: /^[a-z0-9.-]{1,120}$/ }),
  key: S.maybe(S.str({ max: 256 })),
  at: S.int({ min: 0 }),
  payload: S.any("checked against the topic's schema after the envelope"),
  sealed: S.str({ max: 32 * 1024 * 1024, re: /^[A-Za-z0-9_-]+$/ }),
}, { req: ["v", "id", "from", "topic", "at"] });

/** Error with a code and no value in its message. */
const busError = (code, msg, extra) => Object.assign(new Error(msg), { code }, extra || {});
/** A handler error's class for logs and dead letters: name, code and status, never its message (it may quote values). */
const errClass = e => [e && e.name || "Error", e && e.code, e && e.status].filter(x => x !== undefined && x !== null && x !== "").join(":").slice(0, 200);

/** HKDF keys from a bus key: {mac, enc}. */
function deriveKeys(key) {
  const ikm = Buffer.from(String(key), "utf8");
  const k = info => Buffer.from(crypto.hkdfSync("sha256", ikm, Buffer.from("trellis-bus"), Buffer.from(info), 32));
  return { mac: k("mac v1"), enc: k("seal v1") };
}
/** A small LRU set of ids. */
function lruSet(max) {
  const m = new Map();
  return { has: k => m.has(k), add(k) { m.delete(k); m.set(k, 1); if (m.size > max) m.delete(m.keys().next().value); }, get size() { return m.size; } };
}
const inc = (m, k, n = 1) => { m[k] = (m[k] || 0) + n; };

/** Load an adapter module by kind (or take the injected one). */
function adapterModule(kind, injected) {
  if (injected && injected[kind]) return injected[kind];
  try { return require(path.join(__dirname, kind)); }
  catch (e) { if (e.code === "MODULE_NOT_FOUND") throw busError("bus_adapter_missing", `TRELLIS_BUS needs the ${kind} adapter (src/bus/${kind}.js), which is not installed`); throw e; }
}

/** The bus settings (src/bus/config.js) → one adapter's own options: the module's optionsFrom(cfg, {name, instanceId})
 *  (src/bus/amqp.js, src/bus/kafka.js), else the settings under its kind. Stop time-outs are short: a message the bus
 *  holds while it stops waits for the adapter to close (above). */
function adapterOptions(mod, k, cfg, { instanceId, nodeId, role }) {
  const name = `trellis-${role || "server"}${nodeId ? "-" + nodeId : ""}-${instanceId}`.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
  if (typeof mod.optionsFrom === "function") return mod.optionsFrom(cfg, { name, instanceId });
  return Object.assign({}, cfg[k] || {}, { maxMessageBytes: cfg.maxMessageBytes }); // an injected or future adapter
}
/** An adapter's health detail → a short line without secrets: a string as it is (cut), an object reduced to the scalar
 *  fields its module names in healthKeys (none named: nothing shown). */
function healthDetail(d, keys) {
  if (d === undefined || d === null || d === "") return "";
  if (typeof d !== "object") return String(d).slice(0, 80);
  const parts = [];
  for (const k of keys || []) {
    const v = d[k]; if (v === undefined || v === null || v === false || typeof v === "object") continue;
    parts.push(`${k} ${String(v).slice(0, 60)}`);
  }
  return parts.join(", ").slice(0, 160);
}

function createBus(cfg, { logger = null, adapters = null, dataDir = null, nodeId = null, role = "server", also = [], clock = () => Date.now() } = {}) {
  const roles = [role, ...also]; // the parts this process runs
  cfg = Object.assign({ kind: "memory", maxMessageBytes: 256 * 1024, maxAgeMs: 24 * 3600 * 1000, retryAttempts: 5, retryBaseMs: 1000, retryMaxMs: 60000, concurrency: 4, dedupSize: 10000, outboxMaxEntries: 50000, outboxMaxBytes: 64 * 1024 * 1024 }, cfg || {});
  const kind = cfg.kind;
  const brokered = kind !== "memory";
  const log = optionalLog(logger);
  const instanceId = crypto.randomUUID().slice(0, 8);
  const counters = { published: {}, consumed: {}, rejected: {}, retries: {}, deadLetters: {}, dropped: {}, handlerErrors: {}, duplicates: 0 };
  const subs = new Map(); // topic → [sub] (memory) / every subscription (broker)
  const background = new Set(); // memory retries in flight
  const sleepers = new Set(); // abortable back-off timers
  let stopping = false, started = false, working = 0;
  /* While the bus stops, a message a consumer still holds (a retry waiting out its back-off, a delivery that arrived during
     the stop) is neither acknowledged nor refused until the adapters have closed: a refusal on an open RabbitMQ channel
     would dead-letter it, while a closed channel or an uncommitted Kafka offset hands it to the next consumer. */
  let release = () => {};
  const released = new Promise(r => { release = r; });
  const lastDropLog = {};

  /* ---------- shared: topics and payloads ---------- */
  function topicEntry(name) { const t = topicOf(name); if (!t) throw busError("bus_unknown_topic", "unknown bus topic"); return t; }
  /** The payload checked against its topic's schema (an InputError becomes a bus error naming the field, never the value). */
  function checkPayload(t, payload) {
    try { return I.check(t.schema, payload, []); }
    catch (e) { if (e instanceof I.InputError) throw busError("bus_payload_invalid", `bus payload refused (${e.reason}${e.field ? " at " + e.field : ""})`, { reason: e.reason, field: e.field }); throw e; }
  }
  function idOf(id) { if (id === undefined || id === null) return crypto.randomUUID(); const s = String(id); if (!ID_RE.test(s)) throw busError("bus_bad_id", "bus message ids are 1 to 200 letters, digits or . _ : -"); return s; }
  function keyOf(key) { if (key === undefined || key === null) return null; const s = String(key); if (s.length > 256 || I.CTRL_ANY.test(s)) throw busError("bus_bad_key", "bus message keys are at most 256 characters without control characters"); return s; }
  const sleep = ms => new Promise((resolve, reject) => {
    if (stopping) return void released.then(() => reject(busError("bus_stopping", "the bus is stopping")));
    const s = { reject }; const t = setTimeout(() => { sleepers.delete(s); resolve(); }, ms); if (t.unref) t.unref();
    s.cancel = () => { clearTimeout(t); sleepers.delete(s); reject(busError("bus_stopping", "the bus is stopping")); };
    sleepers.add(s);
  });
  const backoffMs = a => Math.min(cfg.retryMaxMs, cfg.retryBaseMs * 2 ** Math.min(a - 1, 20)) * (0.8 + Math.random() * 0.4);

  /** Run handler with retries from attempt `from` (see the header); dead-letter after the last. */
  async function runWithRetry(t, handler, msg, from) {
    for (let a = from; ; a++) {
      if (stopping) { await released; throw busError("bus_stopping", "the bus is stopping"); }
      working++;
      try { const r = await handler(Object.assign({}, msg, { attempt: a })); inc(counters.consumed, t.name); return r; }
      catch (e) {
        inc(counters.handlerErrors, t.name);
        if (stopping) { await released; throw e; }
        if (a >= cfg.retryAttempts) {
          // An adapter whose broker dead-letters (brokerDeadLetters, RabbitMQ): refuse the message; the broker moves the
          // original (still signed and sealed) to its durable "<queue>.dlq". Others: publish "<topic>.dlq" through the outbox.
          if (brokered && t.mode !== "broadcast" && !t.dlqOf && ad[adapterFor(t, kind)].mod.brokerDeadLetters === true) {
            inc(counters.deadLetters, t.name);
            log("warn", "bus handler failed every attempt; message dead-lettered", { topic: t.name, id: msg.id, attempts: a, error: errClass(e), to: "broker dead-letter queue" });
            throw busError("bus_dead_letter", "the handler failed every attempt");
          }
          await deadLetter(t, msg, a, e); return undefined;
        }
        inc(counters.retries, t.name);
      } finally { working--; }
      await sleep(backoffMs(a));
    }
  }
  async function deadLetter(t, msg, attempts, e) {
    inc(counters.deadLetters, t.name);
    log("warn", "bus handler failed every attempt; message dead-lettered", { topic: t.name, id: msg.id, attempts, error: errClass(e), to: t.mode === "broadcast" || t.dlqOf ? "dropped" : t.name + ".dlq" });
    if (t.mode === "broadcast" || t.dlqOf) return;
    const d = dlqOf(t);
    await publish(d.name, { topic: t.name, id: msg.id, attempts, error: errClass(e), failedAt: clock(), payload: msg.payload }, { key: msg.key, id: msg.id.slice(0, 190) + ".dlq" });
  }

  /* ---------- memory: in-process dispatch (today's semantics) ---------- */
  const rr = new Map(); // "topic\ngroup" → round-robin counter
  /** Memory: the subscriptions one message goes to (broadcast: all; queue and log: one per group, in turn). */
  function pickTargets(t, list) {
    if (t.mode === "broadcast") return list.slice();
    const groups = new Map();
    for (const s of list) { if (!groups.has(s.group)) groups.set(s.group, []); groups.get(s.group).push(s); }
    const out = [];
    for (const [g, l] of groups) { const k = t.name + "\n" + g; const n = rr.get(k) || 0; rr.set(k, n + 1); out.push(l[n % l.length]); }
    return out;
  }
  async function deliverMemory(t, s, msg) {
    if (s.seen.has(msg.id)) { counters.duplicates++; return; }
    s.seen.add(msg.id);
    try { await s.handler(Object.assign({}, msg, { attempt: 1 })); inc(counters.consumed, t.name); }
    catch (e) {
      inc(counters.handlerErrors, t.name);
      if (cfg.retryAttempts <= 1) { await deadLetter(t, msg, 1, e).catch(() => {}); return; }
      inc(counters.retries, t.name);
      const p = sleep(backoffMs(1)).then(() => runWithRetry(t, s.handler, msg, 2)).catch(err => { if (err && err.code !== "bus_stopping") log("warn", "bus retry failed", { topic: t.name, error: errClass(err) }); });
      background.add(p); p.finally(() => background.delete(p));
    }
  }
  async function publishMemory(t, payload, key, id) {
    const msg = Object.freeze({ id, topic: t.name, key, payload, attempt: 1, publishedAt: clock() });
    inc(counters.published, t.name);
    const list = (subs.get(t.name) || []).filter(s => s.open);
    for (const s of pickTargets(t, list)) await deliverMemory(t, s, msg);
    return { id };
  }

  /* ---------- broker: envelope, outbox, adapters ---------- */
  const keys = brokered ? [deriveKeys(cfg.key)].concat(cfg.previousKey ? [deriveKeys(cfg.previousKey)] : []) : [];
  if (brokered && !cfg.key) throw busError("bus_no_key", "TRELLIS_BUS needs TRELLIS_BUS_KEY");
  const sign = (bytes, k = keys[0]) => crypto.createHmac("sha256", k.mac).update(bytes).digest();
  function seal(t, id, payload) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", keys[0].enc, iv); c.setAAD(Buffer.from(t.name + "\n" + id));
    const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(payload), "utf8")), c.final()]);
    return Buffer.concat([iv, ct, c.getAuthTag()]).toString("base64url");
  }
  function unseal(t, id, sealed, k) {
    const b = Buffer.from(sealed, "base64url"); if (b.length < 29) throw busError("seal", "short");
    const d = crypto.createDecipheriv("aes-256-gcm", k.enc, b.subarray(0, 12)); d.setAAD(Buffer.from(t.name + "\n" + id)); d.setAuthTag(b.subarray(b.length - 16));
    return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString("utf8");
  }
  /** Build the signed message of a checked payload → {value: Buffer, headers}. */
  function envelope(t, payload, key, id) {
    const env = { v: 1, id, from: t.from.find(r => roles.includes(r)), topic: t.name, key, at: clock() };
    if (t.sealed) env.sealed = seal(t, id, payload); else env.payload = payload;
    const value = Buffer.from(JSON.stringify(env), "utf8");
    return { value, headers: { [SIG_HEADER]: "v1=" + sign(value).toString("hex") } };
  }
  /** Why a correctly signed envelope does not belong here and now: another topic, a sender that may not publish it, its time. */
  function misplaced(t, env) {
    if (env.topic !== t.name) return "topic";
    if (!t.from.includes(env.from)) return "sender";
    const now = clock();
    if (env.at > now + FUTURE_MS) return "future";
    return t.mode !== "log" && now - env.at > cfg.maxAgeMs ? "stale" : null;
  }
  /** A received message → {ok: true, env, payload} or {ok: false, reason} (see the header for the order of checks). */
  function verify(t, value, headers) {
    if (!Buffer.isBuffer(value) || value.length > cfg.maxMessageBytes) return { ok: false, reason: "size" };
    const h = headers && (headers[SIG_HEADER] || headers[SIG_HEADER.toUpperCase()]);
    const m = SIG_RE.exec(String(h || ""));
    if (!m) return { ok: false, reason: "signature" };
    const got = Buffer.from(m[1], "hex");
    let key = null;
    for (const k of keys) if (crypto.timingSafeEqual(sign(value, k), got)) { key = k; break; }
    if (!key) return { ok: false, reason: "signature" };
    let env, parsed;
    try { parsed = I.parseJson(value.toString("utf8"), { maxDepth: 32 }); } catch (e) { return { ok: false, reason: "json" }; }
    try { env = I.check(ENVELOPE, parsed, []); } catch (e) { return { ok: false, reason: "envelope" }; }
    const wrong = misplaced(t, env); if (wrong) return { ok: false, reason: wrong };
    let raw = env.payload;
    if (t.sealed) {
      if (typeof env.sealed !== "string" || "payload" in env) return { ok: false, reason: "seal" };
      let text; try { text = unseal(t, env.id, env.sealed, key); } catch (e) { return { ok: false, reason: "seal" }; }
      try { raw = I.parseJson(text, { maxDepth: 32 }); } catch (e) { return { ok: false, reason: "schema" }; }
    } else if ("sealed" in env || !("payload" in env)) return { ok: false, reason: "envelope" };
    try { return { ok: true, env, payload: I.check(t.schema, raw, []) }; }
    catch (e) { return { ok: false, reason: "schema", field: e && e.field }; }
  }
  function reject(t, reason, field) {
    inc(counters.rejected, reason);
    log("warn", "bus message refused", { topic: t.name, reason, field: field || undefined });
  }

  const kinds = adapterKinds(kind);
  const ad = {}; // kind → {adapter, up, starting}
  for (const k of kinds) {
    const mod = adapterModule(k, adapters);
    ad[k] = { mod, adapter: mod.create(adapterOptions(mod, k, cfg, { instanceId, nodeId, role }), { logger }), up: false, failures: 0, timer: null };
  }
  const outbox = brokered && dataDir ? createOutbox({
    file: path.join(dataDir, "_bus-outbox.log"), maxEntries: cfg.outboxMaxEntries, maxBytes: cfg.outboxMaxBytes, logger, clock,
    send: async e => { const a = ad[e.a]; if (!a || !a.up) throw busError("bus_unavailable", "adapter not connected"); await a.adapter.publish(e.t, e.v, { key: e.k, id: e.i, headers: e.h }); },
  }) : null;

  /** Connect one adapter, retrying in the background; then apply the subscriptions waiting for it. */
  async function connect(k) {
    const a = ad[k];
    if (stopping || a.up) return;
    try { await a.adapter.start(); a.up = true; a.failures = 0; log("info", "message broker connected", { adapter: k }); }
    catch (e) {
      a.failures++;
      if (a.failures === 1 || a.failures % 10 === 0) log("warn", "message broker not reachable; retrying in the background", { adapter: k, failures: a.failures, error: errClass(e) });
      const ms = Math.min(30000, 500 * 2 ** Math.min(a.failures - 1, 6));
      a.timer = setTimeout(() => { a.timer = null; connect(k); }, ms); if (a.timer.unref) a.timer.unref();
      return;
    }
    for (const list of subs.values()) for (const s of list) if (s.adapterKind === k && s.open && !s.handle) attach(s);
  }
  async function attach(s) {
    const a = ad[s.adapterKind];
    if (!a.up || s.attaching || s.handle || !s.open) return;
    s.attaching = true;
    try { s.handle = await a.adapter.subscribe(s.topic.name, { group: s.brokerGroup, mode: s.topic.mode, concurrency: s.concurrency, onMessage: s.onMessage }); if (!s.open) { await s.handle.close().catch(() => {}); s.handle = null; } }
    catch (e) { log("warn", "bus subscription failed; retrying", { topic: s.topic.name, error: errClass(e) }); const t = setTimeout(() => attach(s), 2000); if (t.unref) t.unref(); }
    finally { s.attaching = false; }
  }
  /** The adapter-side consumer of one subscription (see the header). */
  function consumer(t, s) {
    const seen = lruSet(cfg.dedupSize), inflight = new Set();
    return async raw => {
      if (stopping) { await released; throw busError("bus_stopping", "the bus is stopping"); } // redelivered elsewhere / later
      const v = verify(t, raw && raw.value, raw && raw.headers);
      if (!v.ok) { reject(t, v.reason, v.field); return; }
      const id = v.env.id;
      if (seen.has(id) || inflight.has(id)) { counters.duplicates++; return; }
      inflight.add(id);
      s.active++;
      try {
        await runWithRetry(t, s.handler, { id, topic: t.name, key: v.env.key, payload: v.payload, attempt: 1, publishedAt: v.env.at }, Math.max(1, Number(raw.attempt) || 1));
        seen.add(id);
      } finally { inflight.delete(id); s.active--; }
    };
  }

  /* ---------- the API ---------- */
  /** Refuse a topic that this process's roles may not publish (src/bus/topics.js `from`). */
  function mayPublish(t) { if (!t.from.some(r => roles.includes(r))) throw busError("bus_wrong_sender", `a ${role} process does not publish ${t.name}`); }
  async function publish(name, payload, { key = null, id } = {}) {
    const t = topicEntry(name); mayPublish(t);
    const p = checkPayload(t, payload);
    const mid = idOf(id), mkey = keyOf(key);
    if (!brokered) return publishMemory(t, p, mkey, mid);
    if (!outbox) throw busError("bus_no_outbox", "this process does not publish to the bus (no data directory)");
    const { value, headers } = envelope(t, p, mkey, mid);
    if (value.length > cfg.maxMessageBytes) throw busError("bus_message_too_large", "bus message larger than TRELLIS_BUS_MAX_MESSAGE_BYTES");
    await outbox.append({ t: t.name, k: mkey, i: mid, a: adapterFor(t, kind), h: headers, v: value });
    inc(counters.published, t.name);
    return { id: mid };
  }
  async function emit(name, payload, opts) {
    try { await publish(name, payload, opts); return true; }
    catch (e) {
      inc(counters.dropped, name);
      const now = Date.now();
      if (!lastDropLog[name] || now - lastDropLog[name] > 60000) { lastDropLog[name] = now; log(["bus_payload_invalid", "bus_unknown_topic", "bus_wrong_sender"].includes(e.code) ? "error" : "warn", "bus message not published", { topic: String(name).slice(0, 120), error: errClass(e), reason: e.reason, field: e.field }); }
      return false;
    }
  }
  async function job(name, payload, opts = {}) {
    if (brokered) { const r = await publish(name, payload, opts); return { queued: true, ok: true, id: r.id }; }
    const t = topicEntry(name); mayPublish(t);
    const p = checkPayload(t, payload);
    const list = (subs.get(t.name) || []).filter(s => s.open);
    if (!list.length) throw busError("bus_no_handler", "no handler for this bus topic");
    const s = pickTargets(t, list)[0];
    inc(counters.published, t.name);
    const r = await s.handler({ id: idOf(opts.id), topic: t.name, key: keyOf(opts.key), payload: p, attempt: 1, publishedAt: clock() });
    inc(counters.consumed, t.name);
    return r;
  }
  async function subscribe(name, { group, handler, concurrency } = {}) {
    const t = topicEntry(name);
    if (typeof handler !== "function") throw new TypeError("subscribe needs a handler");
    const g = String(group || role);
    if (!/^[A-Za-z0-9_.-]{1,100}$/.test(g)) throw busError("bus_bad_group", "bus groups are 1 to 100 letters, digits or . _ -");
    const s = { topic: t, group: g, handler, open: true, active: 0, seen: lruSet(cfg.dedupSize), concurrency: Math.max(1, Math.min(256, Number(concurrency) || cfg.concurrency)), handle: null };
    if (!subs.has(t.name)) subs.set(t.name, []);
    subs.get(t.name).push(s);
    if (brokered) {
      s.adapterKind = adapterFor(t, kind);
      // broadcast: every running instance is its own group (the adapter fans out per group)
      s.brokerGroup = t.mode === "broadcast" ? `${g}.${nodeId || role}.${instanceId}` : g;
      s.onMessage = consumer(t, s);
      if (started) await attach(s);
    }
    return {
      async close() {
        s.open = false; subs.set(t.name, (subs.get(t.name) || []).filter(x => x !== s));
        if (s.handle) { const h = s.handle; s.handle = null; await h.close().catch(() => {}); }
      },
    };
  }

  return {
    kind, brokered, instanceId,
    publish, emit, job, subscribe,
    async start() {
      if (started) return; started = true; stopping = false;
      if (!brokered) return;
      if (outbox) { outbox.open(); outbox.start(); }
      await Promise.all(kinds.map(k => connect(k)));
    },
    async stop({ drainMs = 5000 } = {}) {
      if (stopping) return; stopping = true;
      if (!brokered) { release(); for (const s of [...sleepers]) s.cancel(); await Promise.race([Promise.allSettled([...background]), new Promise(r => { const t = setTimeout(r, 2000); if (t.unref) t.unref(); })]); started = false; return; }
      // running handlers finish (up to drainMs); the outbox sends what it can; the adapters close (subscriptions stop,
      // unacknowledged messages go back to the broker); only then are the messages held above let go
      const t0 = Date.now();
      while (working > 0 && Date.now() - t0 < drainMs) await new Promise(r => setTimeout(r, 20));
      if (outbox) await outbox.stop({ drainMs: Math.max(0, drainMs - (Date.now() - t0)) });
      for (const list of subs.values()) for (const s of list) s.handle = null;
      await Promise.all(kinds.map(async k => { const a = ad[k]; if (a.timer) clearTimeout(a.timer); if (a.up) { a.up = false; await a.adapter.stop().catch(e => log("warn", "message broker did not close cleanly", { adapter: k, error: errClass(e) })); } }));
      release(); for (const s of [...sleepers]) s.cancel();
      started = false;
    },
    health() {
      if (!brokered) return { ok: true, kind, detail: "in-process" };
      const parts = []; let ok = true;
      for (const k of kinds) { const a = ad[k]; let h = { ok: false, detail: "not connected" }; try { h = a.up ? a.adapter.health() || {} : h; } catch (e) { h = { ok: false, detail: "health check failed" }; } if (!h.ok) ok = false; const d = healthDetail(h.detail, a.mod.healthKeys); parts.push(`${k}: ${h.ok ? "ok" : "down"}${d ? " (" + d + ")" : ""}`); }
      if (outbox) { const o = outbox.stats(); if (o.full) ok = false; parts.push(`outbox: ${o.depth} pending${o.full ? ", full" : ""}`); }
      return { ok, kind, detail: parts.join("; ") };
    },
    stats() {
      const o = outbox ? outbox.stats() : null;
      const up = brokered ? (kinds.every(k => ad[k].up) ? 1 : 0) : 1;
      return {
        bus_up: up,
        bus_published_total: Object.assign({}, counters.published), bus_consumed_total: Object.assign({}, counters.consumed),
        bus_rejected_total: Object.assign({}, counters.rejected), bus_retries_total: Object.assign({}, counters.retries),
        bus_dead_letters_total: Object.assign({}, counters.deadLetters), bus_dropped_total: Object.assign({}, counters.dropped),
        bus_handler_errors_total: Object.assign({}, counters.handlerErrors), bus_duplicates_total: counters.duplicates,
        bus_outbox_depth: o ? o.depth : 0, bus_outbox_bytes: o ? o.bytes : 0, bus_outbox_full: o ? o.full : 0,
        bus_outbox_oldest_seconds: o ? Math.round(o.oldestAgeMs / 1000) : 0, bus_outbox_send_errors_total: o ? o.sendErrors : 0,
      };
    },
    /** Test seam: the outbox (null in memory mode or without a data directory). */
    get outbox() { return outbox; },
  };
}

module.exports = { createBus, deriveKeys, adapterModule, SIG_HEADER, errClass };
