"use strict";
/* ============================================================================================================
 * Kafka adapter (Trellis message bus)
 *
 * Scope: a dependency-free Apache Kafka client for the bus core (bus/index.js), written from the public protocol
 * guide (kafka.apache.org/protocol) and the KIPs; no code from existing client libraries. It speaks one non-flexible
 * version of each API, all inside the ranges of Kafka 3.x and 4.x brokers, and refuses clearly at connect time when a
 * broker does not offer them (ApiVersions v0):
 *   Produce v3 (RecordBatch v2, CRC-32C, headers, optional gzip), Fetch v4, ListOffsets v1, Metadata v5,
 *   InitProducerId v0 (idempotent producer), FindCoordinator v1, JoinGroup v2, SyncGroup v1, Heartbeat v1,
 *   LeaveGroup v1, OffsetCommit v2, OffsetFetch v1, CreateTopics v2 (opts.autoCreate), SaslHandshake v1,
 *   SaslAuthenticate v0 (PLAIN, SCRAM-SHA-256, SCRAM-SHA-512). Helpers: kafka-codec.js, kafka-protocol.js,
 *   kafka-conn.js, kafka-sasl.js.
 *
 * Contract: create(opts, { logger }) -> { start, stop, publish, subscribe, health }.
 *   publish(topic, value, { key, id, headers }) resolves once the partition leader acked with acks=-1. The producer is
 *   idempotent (producer id / epoch, a sequence per partition, one batch in flight per partition, a retried batch keeps
 *   its sequence), so a retry after a lost answer does not duplicate. The id travels in the "trellis-id" record header.
 *   Keys use the Java client's murmur2 partitioner, so a key lands on the same partition as with other Kafka tools;
 *   null keys go round-robin.
 *   subscribe(topic, { group, mode, concurrency, onMessage }) -> { close }. An offset is committed only when its handler
 *   resolved and so did every earlier offset in the partition. A rejected handler stops that partition at the failed
 *   offset; once its in-flight handlers settle it is fetched again from there (attempt + 1, with backoff).
 *
 * Mode mapping:
 *   queue     -> consumer group "trellis.<group>": competing consumers across nodes; within a partition up to
 *                `concurrency` handlers run at once and may finish out of order (commits stay gap-free).
 *   log       -> the same group "trellis.<group>", but per-key order: a key's next record waits for the previous one.
 *   broadcast -> a group unique to this adapter instance and subscription ("trellis.<group>.bcast.<instance>.<n>"),
 *                starting at the latest offset; queue/log groups without a committed offset start at the earliest.
 *   Assignor: range (eager). Rebalance: stop dispatching -> finish in-flight handlers (up to the rebalance timeout)
 *   -> commit -> rejoin.
 *
 * Security: TLS via node:tls with certificate verification on (opts.tls.ca to pin a CA); a non-loopback broker
 *   (including advertised ones) needs TLS plus SASL or a client certificate unless opts.allowPlaintext. Frames above
 *   opts.maxFrameBytes, negative sizes, unknown correlation ids and undecodable bodies drop the connection. Credentials
 *   never reach logs, errors or health().
 *
 * Limits: one topic per subscription; no transactions (read_uncommitted); no incremental fetch sessions; no
 *   cooperative rebalancing or static membership; consumes uncompressed, gzip and (when node:zlib has it) zstd
 *   batches, not snappy or lz4; produces uncompressed or gzip; SCRAM passwords are not SASLprep-normalised; a producer
 *   id reset (UNKNOWN_PRODUCER_ID / OUT_OF_ORDER_SEQUENCE_NUMBER) can duplicate the batch being retried; offsets and
 *   ids are JavaScript numbers (exact to 2^53).
 * ============================================================================================================ */
const crypto = require("node:crypto");
const { Connection, KafkaConnectionError, checkTransportPolicy } = require("./kafka-conn");
const P = require("./kafka-protocol");
const { ERR, KafkaError, STALE_METADATA, COORDINATOR_MOVED } = P;
const { partitionForKey, encodeRecordBatch, decodeRecordBatches, KafkaProtocolError } = require("./kafka-codec");
const { optionalLog } = require("../log");

const ID_HEADER = "trellis-id";
const NAME_RE = /^[A-Za-z0-9._-]{1,249}$/;
const MODES = new Set(["queue", "broadcast", "log"]);
const FATAL_CONN = new Set(["KAFKA_INSECURE", "KAFKA_UNSUPPORTED_VERSION", "KAFKA_SASL", "KAFKA_TLS"]);

const sleep = ms => new Promise(r => { const t = setTimeout(r, Math.max(0, ms)); if (t.unref) t.unref(); });
const jitter = ms => Math.round(ms * (0.8 + Math.random() * 0.4));
const isRetriable = e => !!e && (e.retriable === true || e instanceof KafkaProtocolError) && !FATAL_CONN.has(e.code);
const errMsg = e => String((e && e.message) || e).slice(0, 300);

function parseHostPort(s) {
  const str = String(s).trim();
  let m = /^\[([^\]]+)\](?::(\d+))?$/.exec(str);
  if (m) return { host: m[1], port: Number(m[2] || 9092) };
  m = /^([^:]+)(?::(\d+))?$/.exec(str);
  if (!m) throw new TypeError("kafka: bad broker address " + JSON.stringify(str));
  const port = Number(m[2] || 9092);
  if (!(port > 0 && port < 65536)) throw new TypeError("kafka: bad broker port in " + JSON.stringify(str));
  return { host: m[1], port };
}

function normalize(opts = {}) {
  const list = Array.isArray(opts.brokers) ? opts.brokers : String(opts.brokers || "").split(",");
  const brokers = list.map(s => String(s).trim()).filter(Boolean).map(parseHostPort);
  if (!brokers.length) throw new TypeError("kafka: opts.brokers is required (host:port list)");
  let sasl = null;
  if (opts.sasl) {
    const mechanism = String(opts.sasl.mechanism || "PLAIN").toUpperCase();
    if (!["PLAIN", "SCRAM-SHA-256", "SCRAM-SHA-512"].includes(mechanism)) throw new TypeError("kafka: sasl.mechanism must be PLAIN, SCRAM-SHA-256 or SCRAM-SHA-512");
    if (typeof opts.sasl.username !== "string" || typeof opts.sasl.password !== "string") throw new TypeError("kafka: sasl.username and sasl.password must be strings");
    sasl = { mechanism, username: opts.sasl.username, password: opts.sasl.password };
  }
  const tls = opts.tls ? (typeof opts.tls === "object" ? Object.assign({}, opts.tls) : {}) : null;
  let autoCreate = null;
  if (opts.autoCreate) {
    const a = typeof opts.autoCreate === "object" ? opts.autoCreate : {};
    autoCreate = { partitions: Number(a.partitions || opts.partitions || 3), replicationFactor: a.replicationFactor ?? opts.replicationFactor ?? null };
  }
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  const compression = opts.compression === "gzip" ? "gzip" : "none";
  return {
    brokers, sasl, tls, autoCreate, compression,
    allowPlaintext: opts.allowPlaintext === true,
    clientId: String(opts.clientId || "trellis").slice(0, 100),
    instanceId: String(opts.instanceId || crypto.randomBytes(6).toString("hex")).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 64),
    requestTimeoutMs: n(opts.requestTimeoutMs, 30000),
    connectTimeoutMs: n(opts.connectTimeoutMs, 10000),
    deliveryTimeoutMs: n(opts.deliveryTimeoutMs, 120000),
    sessionTimeoutMs: n(opts.sessionTimeoutMs, 10000),
    heartbeatIntervalMs: n(opts.heartbeatIntervalMs, 3000),
    rebalanceTimeoutMs: n(opts.rebalanceTimeoutMs, 30000),
    subscribeTimeoutMs: n(opts.subscribeTimeoutMs, 90000),
    shutdownTimeoutMs: n(opts.shutdownTimeoutMs, 15000),
    commitIntervalMs: n(opts.commitIntervalMs, 1000),
    metadataMaxAgeMs: n(opts.metadataMaxAgeMs, 300000),
    partitionCheckMs: n(opts.partitionCheckMs, 30000),
    fetchMaxWaitMs: n(opts.fetchMaxWaitMs, 500),
    fetchMaxBytes: n(opts.fetchMaxBytes, 8 * 1024 * 1024),
    partitionMaxBytes: n(opts.partitionMaxBytes, 1024 * 1024),
    maxFrameBytes: n(opts.maxFrameBytes, 0) || n(opts.fetchMaxBytes, 8 * 1024 * 1024) + 1024 * 1024,
    maxBufferedPerPartition: n(opts.maxBufferedPerPartition, 500),
    maxBatchRecords: n(opts.maxBatchRecords, 500),
    maxBatchBytes: n(opts.maxBatchBytes, 900 * 1024),
    retryBackoffMs: n(opts.retryBackoffMs, 100),
    maxRetryBackoffMs: n(opts.maxRetryBackoffMs, 10000),
    reconnectBackoffMs: n(opts.reconnectBackoffMs, 100),
    reconnectBackoffMaxMs: n(opts.reconnectBackoffMaxMs, 10000),
    scramNonce: opts._scramNonce, // tests only (RFC 7677 vector)
  };
}

/* ------------------------------------------------------------------------------------------------------------
 * Cluster: metadata, per-broker connection pool (one connection per broker and lane), reconnect backoff
 * ------------------------------------------------------------------------------------------------------------ */
class Cluster {
  constructor(cfg, log) {
    this.cfg = cfg; this.log = log;
    this.brokers = new Map(); this.controllerId = -1;
    this.topics = new Map(); this.interest = new Set();
    this.conns = new Map(); this.backoff = new Map();
    this.closed = false; this.metaInflight = null; this.metaAt = 0;
    this.failures = 0; this.lastOkAt = 0; this.lastError = null;
  }
  connCfg(host, port) {
    const c = this.cfg;
    return { host, port, clientId: c.clientId, tls: c.tls, sasl: c.sasl, requestTimeoutMs: c.requestTimeoutMs, connectTimeoutMs: c.connectTimeoutMs, maxFrameBytes: c.maxFrameBytes, allowPlaintext: c.allowPlaintext, scramNonce: c.scramNonce };
  }
  async _open(key, host, port) {
    const hp = `${host}:${port}`;
    const b = this.backoff.get(hp);
    if (b && b.until > Date.now()) await sleep(b.until - Date.now());
    if (this.closed) throw new KafkaConnectionError("kafka adapter stopped");
    const c = new Connection(this.connCfg(host, port));
    try { await c.connect(); } catch (e) {
      const fails = (b ? b.fails : 0) + 1;
      this.backoff.set(hp, { fails, until: Date.now() + jitter(Math.min(this.cfg.reconnectBackoffMaxMs, this.cfg.reconnectBackoffMs * 2 ** (fails - 1))) });
      this._noteFail(e);
      throw e;
    }
    this.backoff.delete(hp);
    c.on("closed", err => {
      const e = this.conns.get(key); if (e && e.conn === c) this.conns.delete(key);
      if (!this.closed && err && !/closed by client/.test(err.message)) this.log("debug", "kafka connection closed", { broker: hp, reason: errMsg(err) });
    });
    return c;
  }
  connTo(key, host, port) {
    const e = this.conns.get(key);
    if (e) { if (e.conn && e.conn.alive) return Promise.resolve(e.conn); if (e.promise) return e.promise; }
    if (this.closed) return Promise.reject(new KafkaConnectionError("kafka adapter stopped"));
    const promise = this._open(key, host, port).then(c => {
      if (this.closed) { c.close(); throw new KafkaConnectionError("kafka adapter stopped"); }
      this.conns.set(key, { conn: c }); return c;
    }, err => { if (this.conns.get(key) && this.conns.get(key).promise === promise) this.conns.delete(key); throw err; });
    this.conns.set(key, { promise });
    return promise;
  }
  async nodeConn(nodeId, lane = "main") {
    let b = this.brokers.get(nodeId);
    if (!b) { await this.refresh(); b = this.brokers.get(nodeId); }
    if (!b) throw new KafkaConnectionError(`unknown broker id ${nodeId}`);
    return this.connTo(`${nodeId}/${lane}`, b.host, b.port);
  }
  async anyConn() {
    for (const [key, e] of this.conns) if (e.conn && e.conn.alive && key.endsWith("/main")) return e.conn;
    const cands = [...[...this.brokers].map(([id, b]) => ({ key: `${id}/main`, host: b.host, port: b.port })),
      ...this.cfg.brokers.map(b => ({ key: `boot:${b.host}:${b.port}/main`, host: b.host, port: b.port }))];
    const until = c => (this.backoff.get(`${c.host}:${c.port}`) || { until: 0 }).until;
    cands.sort((a, b) => until(a) - until(b));
    let last = null;
    for (const c of cands) {
      try { return await this.connTo(c.key, c.host, c.port); } catch (e) { last = e; if (!isRetriable(e)) throw e; }
    }
    throw last || new KafkaConnectionError("no Kafka brokers reachable");
  }
  /** one request to a broker id (or "any"), counting successes and failures for health() */
  async call(target, lane, api, body, opts) {
    try {
      const conn = target === "any" ? await this.anyConn() : await this.nodeConn(target, lane);
      const res = await conn.request(api, body, opts);
      this.failures = 0; this.lastOkAt = Date.now();
      return res;
    } catch (e) { this._noteFail(e); throw e; }
  }
  _noteFail(e) {
    if (e instanceof KafkaConnectionError || e instanceof KafkaProtocolError) { this.failures++; this.lastError = { at: new Date().toISOString(), message: errMsg(e) }; }
  }
  closeLane(lane) {
    for (const [key, e] of [...this.conns]) if (key.endsWith("/" + lane)) { this.conns.delete(key); if (e.conn) e.conn.close(); else if (e.promise) e.promise.then(c => c.close(), () => {}); }
  }
  addBroker(nodeId, host, port) {
    const b = this.brokers.get(nodeId);
    if (b && (b.host !== host || b.port !== port)) this._dropNode(nodeId);
    this.brokers.set(nodeId, { host, port });
  }
  _dropNode(nodeId) {
    for (const [key, e] of [...this.conns]) if (key.startsWith(nodeId + "/")) { this.conns.delete(key); if (e.conn) e.conn.close(); }
  }

  refresh() {
    if (this.metaInflight) {
      const m = this.metaInflight;
      if ([...this.interest].every(t => m.topics.has(t))) return m.promise;
      return m.promise.catch(() => {}).then(() => this.refresh()); // a topic was added meanwhile: ask again
    }
    const topics = new Set(this.interest);
    const promise = (async () => {
      try {
        const res = await this.call("any", "main", "Metadata", { topics: [...topics], allowAutoTopicCreation: false });
        const seen = new Set();
        for (const b of res.brokers || []) {
          checkTransportPolicy(b.host, this.cfg); // advertised brokers follow the same transport policy
          this.addBroker(b.nodeId, b.host, b.port); seen.add(b.nodeId);
        }
        for (const id of [...this.brokers.keys()]) if (!seen.has(id)) { this._dropNode(id); this.brokers.delete(id); }
        this.controllerId = res.controllerId;
        for (const t of res.topics || []) {
          if (t.errorCode) { this.topics.set(t.name, { error: t.errorCode, count: 0, leaders: new Map() }); continue; }
          const leaders = new Map();
          for (const p of t.partitions || []) leaders.set(p.partition, p.errorCode && p.errorCode !== ERR.REPLICA_NOT_AVAILABLE ? -1 : p.leader);
          this.topics.set(t.name, { error: 0, count: leaders.size, leaders });
        }
        this.metaAt = Date.now();
      } finally { this.metaInflight = null; }
    })();
    this.metaInflight = { topics, promise };
    return promise;
  }
  markStale() { this.refresh().catch(e => this.log("debug", "kafka metadata refresh failed", { error: errMsg(e) })); }
  leaderOf(topic, partition) {
    const t = this.topics.get(topic); if (!t || t.error) return -1;
    const l = t.leaders.get(partition); return l === undefined ? -1 : l;
  }
  async leader(topic, partition) {
    let l = this.leaderOf(topic, partition);
    if (l >= 0 && this.brokers.has(l)) return l;
    this.interest.add(topic); await this.refresh();
    l = this.leaderOf(topic, partition);
    if (l < 0 || !this.brokers.has(l)) throw new KafkaError(ERR.LEADER_NOT_AVAILABLE, `leader for ${topic}[${partition}]`);
    return l;
  }
  /** topic metadata { count, leaders }; creates the topic when allowed (opts.autoCreate) */
  async topic(name, { create = false, allowMissing = false } = {}) {
    if (!this.interest.has(name)) this.interest.add(name);
    let t = this.topics.get(name);
    if (!t || t.error || Date.now() - this.metaAt > this.cfg.metadataMaxAgeMs) { await this.refresh(); t = this.topics.get(name); }
    if (t && t.error === ERR.UNKNOWN_TOPIC_OR_PARTITION && create && this.cfg.autoCreate) {
      await this.createTopic(name);
      for (let i = 0; i < 40; i++) {
        await this.refresh(); t = this.topics.get(name);
        if (t && !t.error && t.count && [...t.leaders.values()].every(l => l >= 0)) break;
        await sleep(Math.min(500, 50 * (i + 1)));
      }
    }
    // a topic whose leaders are being elected (LEADER_NOT_AVAILABLE etc.) is waited for; an unknown one fails fast
    for (let i = 1; t && t.error && t.error !== ERR.UNKNOWN_TOPIC_OR_PARTITION && STALE_METADATA.has(t.error) && i <= 20; i++) {
      await sleep(Math.min(1000, this.cfg.retryBackoffMs * 2 ** i)); await this.refresh(); t = this.topics.get(name);
    }
    if (!t || t.error) {
      if (allowMissing) return { count: 0, leaders: new Map() };
      throw new KafkaError(t ? t.error : ERR.UNKNOWN_TOPIC_OR_PARTITION, `topic ${name}`);
    }
    return t;
  }
  async createTopic(name) {
    const rf = this.cfg.autoCreate.replicationFactor ?? Math.max(1, Math.min(3, this.brokers.size));
    const body = { topics: [{ name, partitions: this.cfg.autoCreate.partitions, replicationFactor: rf }], timeoutMs: this.cfg.requestTimeoutMs };
    for (let i = 0; i < 3; i++) {
      const target = this.controllerId >= 0 && this.brokers.has(this.controllerId) ? this.controllerId : "any";
      const res = await this.call(target, "main", "CreateTopics", body);
      const r = (res.topics || []).find(x => x.name === name);
      const code = r ? r.errorCode : 0;
      if (!code || code === ERR.TOPIC_ALREADY_EXISTS) { this.log("info", "kafka topic created", { topic: name, partitions: body.topics[0].partitions, replicationFactor: rf }); return; }
      if (code !== ERR.NOT_CONTROLLER) throw new KafkaError(code, `create topic ${name}`, r && r.errorMessage);
      await this.refresh();
    }
    throw new KafkaError(ERR.NOT_CONTROLLER, `create topic ${name}`);
  }
  close() {
    this.closed = true;
    for (const e of this.conns.values()) { if (e.conn) e.conn.close(); else if (e.promise) e.promise.then(c => c.close(), () => {}); }
    this.conns.clear();
  }
}

/* ------------------------------------------------------------------------------------------------------------
 * Idempotent producer: one batch in flight per partition, records queued meanwhile are sent together next
 * ------------------------------------------------------------------------------------------------------------ */
class Producer {
  constructor(cluster, cfg, log) {
    this.cluster = cluster; this.cfg = cfg; this.log = log;
    this.pid = -1; this.epoch = -1; this.pidGen = 0; this.pidInflight = null;
    this.queues = new Map(); this.rr = new Map(); this.closed = false;
  }
  ensurePid() {
    if (this.pid >= 0) return Promise.resolve();
    if (this.pidInflight) return this.pidInflight;
    this.pidInflight = (async () => {
      const deadline = Date.now() + this.cfg.requestTimeoutMs;
      for (let attempt = 1; ; attempt++) {
        try {
          const r = await this.cluster.call("any", "main", "InitProducerId", { transactionTimeoutMs: 60000 });
          if (r.errorCode === ERR.CLUSTER_AUTHORIZATION_FAILED) {
            const e = new KafkaError(r.errorCode, "InitProducerId", "the idempotent producer needs the IdempotentWrite permission"); e.retriable = false; throw e;
          }
          if (r.errorCode) throw new KafkaError(r.errorCode, "InitProducerId");
          this.pid = r.producerId; this.epoch = r.producerEpoch; this.pidGen++;
          this.log("debug", "kafka producer id", { producerId: this.pid, epoch: this.epoch });
          return;
        } catch (e) {
          if (!isRetriable(e) || Date.now() > deadline) throw e;
          await sleep(jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** attempt)));
        }
      }
    })().finally(() => { this.pidInflight = null; });
    return this.pidInflight;
  }
  resetPid(gen) { if (this.pidGen === gen) { this.pid = -1; this.epoch = -1; } }

  partitionFor(topic, key, meta) {
    if (key !== null && key !== undefined) return partitionForKey(key, meta.count);
    const up = [...meta.leaders].filter(([, l]) => l >= 0).map(([p]) => p).sort((a, b) => a - b);
    const ps = up.length ? up : Array.from({ length: meta.count }, (_, i) => i);
    const n = (this.rr.get(topic) || 0) + 1; this.rr.set(topic, n & 0x7fffffff);
    return ps[n % ps.length];
  }

  enqueue(topic, partition, record) {
    if (this.closed) return Promise.reject(new Error("kafka adapter stopped"));
    const k = topic + "\u0000" + partition;
    let q = this.queues.get(k);
    if (!q) { q = { topic, partition, items: [], busy: false, seq: 0, gen: -1, single: 0 }; this.queues.set(k, q); }
    return new Promise((resolve, reject) => {
      const size = (record.value ? record.value.length : 0) + (record.key ? record.key.length : 0) + 64;
      q.items.push({ record, resolve, reject, size, deadline: Date.now() + this.cfg.deliveryTimeoutMs });
      this._drain(q);
    });
  }
  async _drain(q) {
    if (q.busy) return;
    q.busy = true;
    try {
      while (q.items.length) {
        let n = 0, bytes = 0;
        const max = q.single > 0 ? 1 : this.cfg.maxBatchRecords;
        while (n < q.items.length && n < max && (n === 0 || bytes + q.items[n].size <= this.cfg.maxBatchBytes)) bytes += q.items[n++].size;
        const batch = q.items.splice(0, n);
        if (q.single > 0) q.single--;
        try {
          const base = await this._send(q, batch.map(i => i.record), Math.min(...batch.map(i => i.deadline)));
          batch.forEach((it, i) => it.resolve({ partition: q.partition, offset: base >= 0 ? base + i : -1 }));
        } catch (e) {
          if (batch.length > 1 && (e.errorCode === ERR.MESSAGE_TOO_LARGE || e.errorCode === ERR.RECORD_LIST_TOO_LARGE)) {
            q.items.unshift(...batch); q.single = batch.length; continue; // resend one by one: only the oversize record fails
          }
          batch.forEach(it => it.reject(e));
        }
      }
    } finally { q.busy = false; }
  }
  async _send(q, records, deadline) {
    let encoded = null, encKey = "";
    for (let attempt = 1; ; attempt++) {
      let err;
      try {
        if (this.closed && Date.now() > deadline) throw new Error("kafka adapter stopped");
        await this.ensurePid();
        if (q.gen !== this.pidGen) { q.gen = this.pidGen; q.seq = 0; }
        const gen = this.pidGen;
        const key = `${this.pid}/${this.epoch}/${q.seq}`;
        if (key !== encKey) { encoded = encodeRecordBatch({ records, producerId: this.pid, producerEpoch: this.epoch, baseSequence: q.seq, compression: this.cfg.compression }); encKey = key; }
        const leader = await this.cluster.leader(q.topic, q.partition);
        const res = await this.cluster.call(leader, "main", "Produce", {
          acks: -1, timeoutMs: this.cfg.requestTimeoutMs, topics: [{ name: q.topic, partitions: [{ partition: q.partition, records: encoded }] }],
        }, { timeoutMs: this.cfg.requestTimeoutMs + 5000 });
        const t = (res.topics || []).find(x => x.name === q.topic);
        const pr = t && (t.partitions || []).find(x => x.partition === q.partition);
        if (!pr) throw new KafkaProtocolError("produce response without the partition");
        if (pr.errorCode === ERR.NONE || pr.errorCode === ERR.DUPLICATE_SEQUENCE_NUMBER) {
          const next = q.seq + records.length; q.seq = next > 0x7fffffff ? next - 0x80000000 : next;
          return pr.errorCode === ERR.NONE ? pr.baseOffset : -1;
        }
        err = new KafkaError(pr.errorCode, `produce ${q.topic}[${q.partition}]`);
        if (STALE_METADATA.has(pr.errorCode)) this.cluster.markStale();
        if ([ERR.OUT_OF_ORDER_SEQUENCE_NUMBER, ERR.UNKNOWN_PRODUCER_ID, ERR.INVALID_PRODUCER_EPOCH, ERR.PRODUCER_FENCED].includes(pr.errorCode)) {
          this.log("warn", "kafka producer state lost; re-initialising the producer id", { topic: q.topic, partition: q.partition, error: P.errName(pr.errorCode) });
          this.resetPid(gen); err.retriable = true;
        }
      } catch (e) {
        err = e;
        if (e instanceof KafkaConnectionError || e instanceof KafkaProtocolError) this.cluster.markStale();
      }
      const wait = jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** (attempt - 1)));
      if (!isRetriable(err) || Date.now() + wait > deadline) throw err;
      this.log("debug", "kafka produce retry", { topic: q.topic, partition: q.partition, attempt, error: errMsg(err) });
      await sleep(wait);
    }
  }
  async flush(timeoutMs) {
    const end = Date.now() + timeoutMs;
    while ([...this.queues.values()].some(q => q.busy || q.items.length) && Date.now() < end) await sleep(20);
    for (const q of this.queues.values()) for (const it of q.items.splice(0)) it.reject(new Error("kafka adapter stopped"));
  }
}

/* ------------------------------------------------------------------------------------------------------------
 * Subscription: one consumer-group member for one topic
 * ------------------------------------------------------------------------------------------------------------ */
let subSeq = 0;
class Subscription {
  constructor(adapter, topic, o) {
    this.a = adapter; this.cluster = adapter.cluster; this.cfg = adapter.cfg; this.log = adapter.log;
    this.topic = topic; this.mode = o.mode; this.group = o.group; this.onMessage = o.onMessage;
    this.concurrency = Math.max(1, Math.min(1000, Math.floor(Number(o.concurrency) || 1)));
    this.id = "s" + (++subSeq);
    this.groupId = o.mode === "broadcast" ? `trellis.${o.group}.bcast.${this.cfg.instanceId}.${adapter.bcastSeq++}` : `trellis.${o.group}`;
    this.reset = o.mode === "broadcast" ? -1 : -2; // ListOffsets timestamps: -1 latest, -2 earliest
    this.lane = "group:" + this.id; this.fetchLane = "fetch:" + this.id;
    this.memberId = ""; this.generation = -1; this.coordinator = null;
    this.assigned = new Map(); this.knownCount = -1;
    this.epoch = 0; this.running = 0; this.rr = 0;
    this.state = "joining"; this.needRejoin = true; this.closing = false; this.failed = null;
    this.waiters = []; this.drainWaiters = []; this.timers = [];
    this.lastPartitionCheck = Date.now(); this.lastError = null;
  }

  async start() {
    await this.cluster.topic(this.topic, { create: true, allowMissing: true });
    let ready, fail;
    this.ready = new Promise((res, rej) => { ready = res; fail = rej; });
    this._ready = ready; this._fail = fail;
    this.loop = this._run();
    const t = setTimeout(() => fail(new Error(`kafka subscribe ${this.topic} (${this.groupId}) timed out: ${this.lastError || "no assignment"}`)), this.cfg.subscribeTimeoutMs);
    if (t.unref) t.unref();
    try { await this.ready; } catch (e) { await this.close().catch(() => {}); throw e; } finally { clearTimeout(t); }
    const hb = setInterval(() => this._heartbeat(), this.cfg.heartbeatIntervalMs);
    const cm = setInterval(() => { if (this.state === "stable") this._commit().catch(e => this.log("debug", "kafka commit failed", { group: this.groupId, error: errMsg(e) })); }, this.cfg.commitIntervalMs);
    for (const t2 of [hb, cm]) { if (t2.unref) t2.unref(); this.timers.push(t2); }
  }

  wake() { const w = this.waiters; this.waiters = []; w.forEach(f => f()); }
  _idle(ms) { return new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); this.waiters.push(() => { clearTimeout(t); r(); }); }); }
  requestRejoin(why) {
    if (this.closing) return;
    if (!this.needRejoin) this.log("info", "kafka group rebalance", { group: this.groupId, topic: this.topic, reason: why });
    this.needRejoin = true; this.wake();
  }

  async _run() {
    while (!this.closing) {
      try {
        if (this.needRejoin) { await this._rebalance(); continue; }
        if (Date.now() - this.lastPartitionCheck > (this.knownCount > 0 ? this.cfg.partitionCheckMs : Math.min(2000, this.cfg.partitionCheckMs))) await this._checkPartitions();
        await this._fetchOnce();
      } catch (e) {
        if (this.closing) break;
        this.lastError = errMsg(e);
        if (!isRetriable(e) && !(e instanceof KafkaError && (e.errorCode === ERR.REBALANCE_IN_PROGRESS || e.errorCode === ERR.ILLEGAL_GENERATION))) {
          this.failed = e; this.state = "failed";
          this.log("error", "kafka subscription failed", { group: this.groupId, topic: this.topic, error: errMsg(e) });
          this._fail(e); return;
        }
        this.log("warn", "kafka consumer error; retrying", { group: this.groupId, topic: this.topic, error: errMsg(e) });
        await this._idle(jitter(Math.min(this.cfg.maxRetryBackoffMs, 500)));
      }
    }
  }

  async _checkPartitions() {
    this.lastPartitionCheck = Date.now();
    await this.cluster.refresh();
    const t = this.cluster.topics.get(this.topic);
    const n = t && !t.error ? t.count : 0;
    if (n !== this.knownCount) this.requestRejoin("partition count changed");
  }

  /* ---------- rebalance: revoke -> finish in-flight -> commit -> join/sync -> positions ---------- */
  async _rebalance() {
    this.needRejoin = false;
    if (this.assigned.size) {
      this.state = "revoking";
      await this._drain(this.cfg.rebalanceTimeoutMs * 0.8);
      await this._commit().catch(e => this.log("debug", "kafka commit on revoke failed", { group: this.groupId, error: errMsg(e) }));
    }
    this.epoch++; this.assigned.clear(); this.state = "joining";
    const t0 = this.cluster.topics.get(this.topic);
    this.knownCount = t0 && !t0.error ? t0.count : 0;
    const assignment = await this._joinSync();
    if (this.needRejoin || this.closing) return;
    const mine = (assignment[this.topic] || []).slice().sort((a, b) => a - b);
    for (const p of mine) this.assigned.set(p, { partition: p, position: -1, committed: -1, entries: [], running: 0, failedAt: null, retryAt: 0, attempts: new Map(), fetchMax: this.cfg.partitionMaxBytes });
    await this._positions([...this.assigned.values()]);
    if (this.needRejoin || this.closing) return;
    this.state = "stable"; this.lastError = null;
    this.log("info", "kafka partitions assigned", { group: this.groupId, topic: this.topic, generation: this.generation, partitions: mine });
    this._ready();
    this.wake();
  }

  async _coordinatorId() {
    if (this.coordinator !== null) return this.coordinator;
    const r = await this.cluster.call("any", "main", "FindCoordinator", { key: this.groupId, keyType: 0 });
    if (r.errorCode) throw new KafkaError(r.errorCode, `FindCoordinator ${this.groupId}`, r.errorMessage);
    checkTransportPolicy(r.host, this.cfg);
    this.cluster.addBroker(r.nodeId, r.host, r.port);
    this.coordinator = r.nodeId;
    return r.nodeId;
  }
  _coordError(e) {
    if (e instanceof KafkaConnectionError || (e instanceof KafkaError && (COORDINATOR_MOVED.has(e.errorCode)))) { this.coordinator = null; }
  }

  async _joinSync() {
    const protocols = [{ name: "range", metadata: P.encodeSubscription([this.topic]) }];
    for (let attempt = 1; ; attempt++) {
      if (this.closing) throw new Error("subscription closing");
      try {
        const coord = await this._coordinatorId();
        const j = await this.cluster.call(coord, this.lane, "JoinGroup", {
          groupId: this.groupId, sessionTimeoutMs: this.cfg.sessionTimeoutMs, rebalanceTimeoutMs: this.cfg.rebalanceTimeoutMs,
          memberId: this.memberId, protocolType: "consumer", protocols,
        }, { timeoutMs: this.cfg.rebalanceTimeoutMs + this.cfg.requestTimeoutMs });
        if (j.errorCode === ERR.MEMBER_ID_REQUIRED) { this.memberId = j.memberId; continue; }
        if (j.errorCode === ERR.UNKNOWN_MEMBER_ID) { this.memberId = ""; continue; }
        if (j.errorCode) throw new KafkaError(j.errorCode, `JoinGroup ${this.groupId}`);
        this.memberId = j.memberId; this.generation = j.generationId;
        const assignments = j.leader === j.memberId ? await this._leaderAssign(j.members || []) : [];
        const s = await this.cluster.call(coord, this.lane, "SyncGroup", { groupId: this.groupId, generationId: this.generation, memberId: this.memberId, assignments });
        if (s.errorCode === ERR.UNKNOWN_MEMBER_ID) { this.memberId = ""; continue; }
        if (s.errorCode === ERR.REBALANCE_IN_PROGRESS || s.errorCode === ERR.ILLEGAL_GENERATION) continue;
        if (s.errorCode) throw new KafkaError(s.errorCode, `SyncGroup ${this.groupId}`);
        return P.decodeAssignment(s.assignment);
      } catch (e) {
        this._coordError(e);
        if (this.closing) throw e;
        const soft = e instanceof KafkaError && e.errorCode === ERR.REBALANCE_IN_PROGRESS;
        if (!soft && !isRetriable(e)) throw e;
        this.lastError = errMsg(e);
        await this._idle(jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** Math.min(attempt, 10))));
      }
    }
  }

  async _leaderAssign(members) {
    const subs = members.map(m => {
      let topics = [];
      try { topics = P.decodeSubscription(m.metadata).topics.filter(t => typeof t === "string" && NAME_RE.test(t)); } catch (e) { /* a member we cannot read gets nothing */ }
      return { memberId: m.memberId, topics };
    });
    const counts = {};
    for (const t of new Set(subs.flatMap(s => s.topics))) {
      const meta = await this.cluster.topic(t, { allowMissing: true });
      counts[t] = meta.count;
    }
    const plan = P.rangeAssign(subs, counts);
    return subs.map(s => ({ memberId: s.memberId, assignment: P.encodeAssignment(plan[s.memberId] || {}) }));
  }

  /** committed offsets (OffsetFetch), else the mode's reset point (ListOffsets) */
  async _positions(list) {
    if (!list.length) return;
    for (let attempt = 1; ; attempt++) {
      if (this.closing || this.needRejoin) return;
      try {
        const coord = await this._coordinatorId();
        const r = await this.cluster.call(coord, this.lane, "OffsetFetch", { groupId: this.groupId, topics: [{ name: this.topic, partitions: list.map(ps => ps.partition) }] });
        const parts = ((r.topics || []).find(t => t.name === this.topic) || { partitions: [] }).partitions || [];
        const bad = parts.find(p => p.errorCode);
        if (bad) throw new KafkaError(bad.errorCode, `OffsetFetch ${this.groupId}`);
        for (const ps of list) {
          const p = parts.find(x => x.partition === ps.partition);
          if (p && p.offset >= 0) { ps.position = p.offset; ps.committed = p.offset; }
        }
        break;
      } catch (e) {
        this._coordError(e);
        if (!isRetriable(e)) throw e;
        await this._idle(jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** attempt)));
      }
    }
    await this._resetOffsets(list.filter(ps => ps.position < 0));
  }

  async _resetOffsets(list) {
    for (let attempt = 1; list.length; attempt++) {
      if (this.closing || this.needRejoin) return;
      const byLeader = new Map();
      try {
        for (const ps of list) { const l = await this.cluster.leader(this.topic, ps.partition); if (!byLeader.has(l)) byLeader.set(l, []); byLeader.get(l).push(ps); }
        const left = [];
        for (const [leader, pss] of byLeader) {
          const r = await this.cluster.call(leader, "main", "ListOffsets", { topics: [{ name: this.topic, partitions: pss.map(ps => ({ partition: ps.partition, timestamp: this.reset })) }] });
          const parts = ((r.topics || []).find(t => t.name === this.topic) || { partitions: [] }).partitions || [];
          for (const ps of pss) {
            const p = parts.find(x => x.partition === ps.partition);
            if (p && !p.errorCode && p.offset >= 0) { ps.position = p.offset; ps.entries = []; }
            else { left.push(ps); if (p && STALE_METADATA.has(p.errorCode)) this.cluster.markStale(); }
          }
        }
        list = left;
        if (!list.length) return;
      } catch (e) { if (!isRetriable(e)) throw e; this.cluster.markStale(); }
      await this._idle(jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** attempt)));
    }
  }

  /* ---------- fetch ---------- */
  async _fetchOnce() {
    if (this.state !== "stable") { await this._idle(100); return; }
    const now = Date.now(); const byLeader = new Map(); let wait = 200;
    for (const ps of this.assigned.values()) {
      if (ps.failedAt !== null || ps.position < 0) continue;
      if (ps.retryAt > now) { wait = Math.min(wait, ps.retryAt - now); continue; }
      if (ps.entries.length >= this.cfg.maxBufferedPerPartition) continue;
      const l = this.cluster.leaderOf(this.topic, ps.partition);
      if (l < 0 || !this.cluster.brokers.has(l)) { this.cluster.markStale(); ps.retryAt = now + this.cfg.retryBackoffMs; continue; }
      if (!byLeader.has(l)) byLeader.set(l, []);
      byLeader.get(l).push(ps);
    }
    if (!byLeader.size) { await this._idle(Math.max(5, wait)); return; }
    const epoch = this.epoch;
    await Promise.all([...byLeader].map(([l, list]) => this._fetchFrom(l, list, epoch)));
  }

  async _fetchFrom(leader, list, epoch) {
    const asked = new Map(list.map(ps => [ps.partition, ps.position]));
    let res;
    try {
      res = await this.cluster.call(leader, this.fetchLane, "Fetch", {
        maxWaitMs: this.cfg.fetchMaxWaitMs, minBytes: 1, maxBytes: this.cfg.fetchMaxBytes,
        topics: [{ name: this.topic, partitions: list.map(ps => ({ partition: ps.partition, offset: ps.position, maxBytes: ps.fetchMax })) }],
      }, { timeoutMs: this.cfg.fetchMaxWaitMs + this.cfg.requestTimeoutMs });
    } catch (e) {
      if (epoch !== this.epoch) return;
      this.lastError = errMsg(e);
      this.cluster.markStale();
      const at = Date.now() + jitter(this.cfg.retryBackoffMs * 4);
      for (const ps of list) ps.retryAt = Math.max(ps.retryAt, at);
      if (!isRetriable(e)) throw e;
      return;
    }
    if (epoch !== this.epoch || this.state !== "stable") return;
    const t = (res.topics || []).find(x => x.name === this.topic);
    const reset = [];
    for (const pr of (t && t.partitions) || []) {
      const ps = this.assigned.get(pr.partition);
      if (!ps || asked.get(pr.partition) !== ps.position || ps.failedAt !== null) continue; // rewound or revoked meanwhile
      if (pr.errorCode === ERR.OFFSET_OUT_OF_RANGE) { this.log("warn", "kafka offset out of range; resetting", { group: this.groupId, topic: this.topic, partition: ps.partition, offset: ps.position }); reset.push(ps); continue; }
      if (pr.errorCode) {
        if (STALE_METADATA.has(pr.errorCode)) this.cluster.markStale();
        else this.log("warn", "kafka fetch error", { topic: this.topic, partition: ps.partition, error: P.errName(pr.errorCode) });
        ps.retryAt = Date.now() + jitter(this.cfg.retryBackoffMs * 2); continue;
      }
      let batches;
      try { batches = decodeRecordBatches(pr.records, { maxDecompressed: this.cfg.fetchMaxBytes * 8 }); } catch (e) {
        this.lastError = errMsg(e);
        this.log("error", "kafka record batch rejected", { topic: this.topic, partition: ps.partition, offset: ps.position, error: errMsg(e) });
        ps.retryAt = Date.now() + 5000; continue;
      }
      if (!batches.length && pr.records && pr.records.length) { ps.fetchMax = Math.min(ps.fetchMax * 2, this.cfg.fetchMaxBytes); continue; }
      for (const b of batches) {
        if (b.lastOffset < ps.position) continue;
        for (const rec of b.records) {
          if (rec.offset < ps.position) continue;
          const headers = {}; let id = null;
          for (const [k, v] of rec.headers) {
            const s = v ? v.toString("utf8") : "";
            if (k === ID_HEADER) id = s; else if (k !== "__proto__" && k !== "constructor" && k !== "prototype") headers[k] = s;
          }
          const key = rec.key ? rec.key.toString("utf8") : null;
          ps.entries.push({ offset: rec.offset, key, k: key === null ? "\u0000" : key, value: rec.value || Buffer.alloc(0), headers, id: id || `${this.topic}-${ps.partition}-${rec.offset}`, state: "queued" });
        }
        ps.position = Math.max(ps.position, b.lastOffset + 1);
      }
    }
    if (reset.length) { for (const ps of reset) ps.position = -1; await this._resetOffsets(reset); }
    this.pump();
  }

  /* ---------- dispatch ---------- */
  pump() {
    if (this.state !== "stable" || this.closing) return;
    const parts = [...this.assigned.values()];
    if (!parts.length) return;
    this.rr = (this.rr + 1) % parts.length;
    for (let i = 0; i < parts.length && this.running < this.concurrency; i++) {
      const ps = parts[(this.rr + i) % parts.length];
      const limit = ps.failedAt;
      if (this.mode === "queue") {
        for (const e of ps.entries) {
          if (this.running >= this.concurrency) break;
          if (limit !== null && e.offset >= limit) break;
          if (e.state === "queued") this._dispatch(ps, e);
        }
      } else {
        const blocked = new Set();
        for (const e of ps.entries) {
          if (limit !== null && e.offset >= limit) break;
          if (e.state === "running" || e.state === "failed" || (e.state === "queued" && blocked.has(e.k))) { blocked.add(e.k); continue; }
          if (e.state !== "queued") continue;
          if (this.running >= this.concurrency) break;
          this._dispatch(ps, e); blocked.add(e.k);
        }
      }
    }
  }

  _dispatch(ps, e) {
    e.state = "running"; ps.running++; this.running++;
    const attempt = (ps.attempts.get(e.offset) || 0) + 1; ps.attempts.set(e.offset, attempt);
    const epoch = this.epoch;
    Promise.resolve()
      .then(() => this.onMessage({ id: e.id, key: e.key, value: e.value, headers: Object.assign({}, e.headers), attempt }))
      .then(() => this._settle(ps, e, epoch, null), err => this._settle(ps, e, epoch, err || new Error("handler rejected")));
  }

  _settle(ps, e, epoch, err) {
    ps.running--; this.running--;
    if (this.running === 0) { const w = this.drainWaiters; this.drainWaiters = []; w.forEach(f => f()); }
    if (epoch !== this.epoch || this.assigned.get(ps.partition) !== ps) return;
    if (!err) {
      e.state = "done"; ps.attempts.delete(e.offset);
      while (ps.entries.length && ps.entries[0].state === "done") ps.entries.shift();
    } else {
      e.state = "failed";
      this.log("warn", "kafka handler failed; the partition will redeliver", { group: this.groupId, topic: this.topic, partition: ps.partition, offset: e.offset, attempt: ps.attempts.get(e.offset), error: errMsg(err) });
      ps.failedAt = ps.failedAt === null ? e.offset : Math.min(ps.failedAt, e.offset);
    }
    if (ps.failedAt !== null) this._maybeRewind(ps);
    this.pump(); this.wake();
  }

  /** once nothing earlier than the failed offset is pending, fetch again from it (after a backoff) */
  _maybeRewind(ps) {
    if (ps.running > 0) return;
    const at = ps.failedAt;
    if (ps.entries.some(e => e.offset < at && e.state !== "done")) return;
    ps.entries = ps.entries.filter(e => e.offset < at);
    ps.position = at; ps.failedAt = null;
    const attempt = ps.attempts.get(at) || 1;
    ps.retryAt = Date.now() + jitter(Math.min(this.cfg.maxRetryBackoffMs, this.cfg.retryBackoffMs * 2 ** (attempt - 1)));
    for (const off of [...ps.attempts.keys()]) if (off < at) ps.attempts.delete(off);
  }

  _drain(timeoutMs) {
    if (this.running === 0) return Promise.resolve(true);
    return new Promise(r => {
      const t = setTimeout(() => { this.log("warn", "kafka handlers still running after the timeout; continuing", { group: this.groupId, running: this.running }); r(false); }, timeoutMs);
      if (t.unref) t.unref();
      this.drainWaiters.push(() => { clearTimeout(t); r(true); });
    });
  }

  commitPoint(ps) { return ps.entries.length ? ps.entries[0].offset : ps.position; }

  async _commit() {
    if (this.committing) { await this.committing.catch(() => {}); }
    if (!this.memberId || this.generation < 0) return;
    const parts = [];
    for (const ps of this.assigned.values()) { const cp = this.commitPoint(ps); if (cp >= 0 && cp > ps.committed) parts.push({ ps, offset: cp }); }
    if (!parts.length) return;
    this.committing = (async () => {
      const coord = await this._coordinatorId();
      const r = await this.cluster.call(coord, this.lane, "OffsetCommit", {
        groupId: this.groupId, generationId: this.generation, memberId: this.memberId,
        topics: [{ name: this.topic, partitions: parts.map(x => ({ partition: x.ps.partition, offset: x.offset })) }],
      });
      const res = ((r.topics || []).find(t => t.name === this.topic) || { partitions: [] }).partitions || [];
      let firstErr = 0;
      for (const x of parts) {
        const p = res.find(y => y.partition === x.ps.partition);
        if (p && !p.errorCode) x.ps.committed = Math.max(x.ps.committed, x.offset);
        else if (p && !firstErr) firstErr = p.errorCode;
      }
      if (firstErr) {
        if (firstErr === ERR.UNKNOWN_MEMBER_ID) { this.memberId = ""; this.requestRejoin("member unknown on commit"); }
        else if (firstErr === ERR.ILLEGAL_GENERATION || firstErr === ERR.REBALANCE_IN_PROGRESS) this.requestRejoin("commit: " + P.errName(firstErr));
        else if (COORDINATOR_MOVED.has(firstErr)) this.coordinator = null;
        throw new KafkaError(firstErr, `OffsetCommit ${this.groupId}`);
      }
    })();
    try { await this.committing; } catch (e) { this._coordError(e); throw e; } finally { this.committing = null; }
  }

  async _heartbeat() {
    // keep the session alive while revoking too: finishing in-flight handlers may outlast the session timeout
    if ((this.state !== "stable" && this.state !== "revoking") || this.hbInflight || this.closing || this.generation < 0) return;
    this.hbInflight = true;
    try {
      const coord = await this._coordinatorId();
      const r = await this.cluster.call(coord, this.lane, "Heartbeat", { groupId: this.groupId, generationId: this.generation, memberId: this.memberId });
      if (r.errorCode === ERR.REBALANCE_IN_PROGRESS) { if (this.state === "stable") this.requestRejoin("rebalance in progress"); }
      else if (r.errorCode === ERR.ILLEGAL_GENERATION) this.requestRejoin("illegal generation");
      else if (r.errorCode === ERR.UNKNOWN_MEMBER_ID) { this.memberId = ""; this.requestRejoin("member unknown (session expired)"); }
      else if (r.errorCode && COORDINATOR_MOVED.has(r.errorCode)) { this.coordinator = null; }
      else if (r.errorCode) this.log("warn", "kafka heartbeat error", { group: this.groupId, error: P.errName(r.errorCode) });
    } catch (e) {
      this._coordError(e);
      this.log("debug", "kafka heartbeat failed", { group: this.groupId, error: errMsg(e) });
    } finally { this.hbInflight = false; }
  }

  async close() {
    if (this.closed) return this.closed;
    this.closed = (async () => {
      this.closing = true;
      for (const t of this.timers) clearInterval(t);
      if (this.state === "joining") this.cluster.closeLane(this.lane); // break a JoinGroup that may wait for a long rebalance
      this.wake();
      const prev = this.state;
      this.state = "closing";
      await Promise.race([this.loop, sleep(this.cfg.fetchMaxWaitMs + 2000)]).catch(() => {});
      await this._drain(this.cfg.shutdownTimeoutMs);
      if (prev !== "joining" && prev !== "failed") {
        await this._commit().catch(e => this.log("warn", "kafka final commit failed", { group: this.groupId, error: errMsg(e) }));
      }
      if (this.memberId && this.coordinator !== null) {
        try {
          const r = await this.cluster.call(this.coordinator, this.lane, "LeaveGroup", { groupId: this.groupId, memberId: this.memberId }, { timeoutMs: 5000 });
          if (r.errorCode && r.errorCode !== ERR.UNKNOWN_MEMBER_ID) this.log("debug", "kafka leave group", { group: this.groupId, error: P.errName(r.errorCode) });
        } catch (e) { this.log("debug", "kafka leave group failed", { group: this.groupId, error: errMsg(e) }); }
      }
      this.epoch++; this.assigned.clear(); this.state = "closed";
      this.cluster.closeLane(this.lane); this.cluster.closeLane(this.fetchLane);
      this.a.subs.delete(this);
    })();
    return this.closed;
  }

  health() {
    return { topic: this.topic, group: this.groupId, mode: this.mode, state: this.state, generation: this.generation, partitions: [...this.assigned.keys()], inFlight: this.running, lastError: this.lastError };
  }
}

/* ------------------------------------------------------------------------------------------------------------ */
function create(opts, { logger } = {}) {
  const cfg = normalize(opts);
  const log = optionalLog(logger);
  const cluster = new Cluster(cfg, log);
  const producer = new Producer(cluster, cfg, log);
  let state = "new"; let metaTimer = null;
  const adapter = { cfg, log, cluster, subs: new Set(), bcastSeq: 0 };

  const checkName = (what, v) => { if (typeof v !== "string" || !NAME_RE.test(v)) throw new TypeError(`kafka: ${what} must match ${NAME_RE}`); };

  return {
    async start() {
      if (state !== "new") throw new Error("kafka adapter already started");
      state = "starting";
      try {
        for (const b of cfg.brokers) checkTransportPolicy(b.host, cfg);
        await cluster.refresh();
        await producer.ensurePid();
      } catch (e) { state = "failed"; cluster.close(); throw e; }
      metaTimer = setInterval(() => cluster.markStale(), cfg.metadataMaxAgeMs);
      if (metaTimer.unref) metaTimer.unref();
      state = "started";
      log("info", "kafka adapter started", { brokers: cluster.brokers.size, tls: !!cfg.tls, sasl: cfg.sasl ? cfg.sasl.mechanism : null, producerId: producer.pid });
    },

    async stop() {
      if (state === "stopped") return;
      const was = state; state = "stopping";
      if (metaTimer) clearInterval(metaTimer);
      await Promise.all([...adapter.subs].map(s => s.close().catch(() => {})));
      producer.closed = true;
      if (was === "started") await producer.flush(cfg.shutdownTimeoutMs);
      cluster.close();
      state = "stopped";
      log("info", "kafka adapter stopped");
    },

    async publish(topic, value, meta = {}) {
      if (state !== "started") throw new Error("kafka adapter not started");
      checkName("topic", topic);
      if (!Buffer.isBuffer(value)) throw new TypeError("kafka: publish value must be a Buffer");
      const { key = null, id, headers = {} } = meta || {};
      if (key !== null && typeof key !== "string") throw new TypeError("kafka: key must be a string or null");
      if (typeof id !== "string" || !id) throw new TypeError("kafka: id must be a non-empty string");
      const tmeta = await cluster.topic(topic, { create: true });
      const partition = producer.partitionFor(topic, key, tmeta);
      const hs = [[ID_HEADER, Buffer.from(id, "utf8")]];
      for (const [k, v] of Object.entries(headers || {})) if (k !== ID_HEADER) hs.push([k, Buffer.from(String(v), "utf8")]);
      return producer.enqueue(topic, partition, { key: key === null ? null : Buffer.from(key, "utf8"), value, headers: hs, timestamp: Date.now() });
    },

    async subscribe(topic, o = {}) {
      if (state !== "started") throw new Error("kafka adapter not started");
      checkName("topic", topic); checkName("group", o.group);
      const mode = o.mode || "queue";
      if (!MODES.has(mode)) throw new TypeError("kafka: mode must be queue, broadcast or log");
      if (typeof o.onMessage !== "function") throw new TypeError("kafka: onMessage must be a function");
      const sub = new Subscription(adapter, topic, Object.assign({}, o, { mode }));
      adapter.subs.add(sub);
      await sub.start();
      return { close: () => sub.close() };
    },

    health() {
      const subs = [...adapter.subs].map(s => s.health());
      const reachable = cluster.failures < 3;
      const ok = state === "started" && reachable && subs.every(s => s.state !== "failed");
      return {
        ok,
        detail: {
          state, brokers: cluster.brokers.size,
          connections: [...cluster.conns.values()].filter(e => e.conn && e.conn.alive).length,
          tls: !!cfg.tls, sasl: cfg.sasl ? cfg.sasl.mechanism : null,
          producerId: producer.pid, consecutiveFailures: cluster.failures, lastError: cluster.lastError,
          subscriptions: subs,
        },
      };
    },
  };
}

/** The bus settings (src/bus/config.js) → this adapter's options (normalize). */
function optionsFrom(cfg, { instanceId }) {
  const c = cfg.kafka || {};
  return {
    brokers: (c.brokers || []).map(b => (typeof b === "string" ? b : `${b.host}:${b.port}`)),
    clientId: c.clientId || "trellis-sync", instanceId,
    tls: c.tls ? (c.ca ? { ca: c.ca } : {}) : null,
    sasl: c.sasl ? { mechanism: String(c.sasl.mechanism).toUpperCase(), username: c.sasl.username, password: c.sasl.password } : null,
    allowPlaintext: c.allowPlaintext === true,
    // topics are created on first use when the broker allows it (replication: up to 3, at most the brokers there are)
    autoCreate: { partitions: 3 },
    shutdownTimeoutMs: 5000,
  };
}
/** The health detail fields the bus shows. */
const healthKeys = Object.freeze(["state", "lastError"]);

// brokerDeadLetters false: Kafka has no dead-letter queue; the bus publishes "<topic>.dlq" through its outbox
module.exports = { create, optionsFrom, healthKeys, brokerDeadLetters: false, ID_HEADER, _internal: { normalize, parseHostPort, Cluster } };
