"use strict";
/**
 * RabbitMQ adapter for the Trellis event bus (zero dependencies; AMQP 0-9-1 written from the public specification and
 * RabbitMQ's documented extensions; no client-library code). The bus core (bus/index.js) owns envelopes, signing,
 * validation, retries, DLQ policy and the outbox; this file only moves bytes.
 *
 * Contract: create(opts, {logger}) -> {start, stop, publish, subscribe, health} (see the bus core).
 *   publish(topic, value: Buffer, {key, id, headers}) resolves on the broker's publisher confirm (basic.ack) and rejects
 *   on basic.nack, a confirm timeout, a closed channel or a lost connection (the core re-publishes from its outbox).
 *   subscribe(topic, {group, mode, concurrency, onMessage}): onMessage resolves -> basic.ack; rejects -> basic.nack with
 *   requeue=false, so the broker dead-letters the message to `trellis.dlx` (routing key = source queue name) and on to
 *   `<queue>.dlq`. The adapter never requeues by itself: backoff and retries are the core's (catch, re-publish, resolve).
 *
 * Topology: one durable topic exchange `trellis` (routing key = topic; topics are dot-separated words, no `*`/`#`) and a
 * durable direct exchange `trellis.dlx`.
 *   queue     -> durable quorum queue `trellis.q.<group>.<topic>`, bound to the topic; competing consumers share it.
 *   broadcast -> a server-named exclusive auto-delete (classic) queue per subscriber instance; its dead letters go to
 *                the durable `trellis.b.<group>.<topic>.dlq` (group defaults to "default").
 *   log       -> AMQP queues are not replayable logs. Mapped to a durable quorum queue `trellis.log.<group>.<topic>` with
 *                x-single-active-consumer (one consumer of the group receives at a time, so broker order holds) and the
 *                adapter runs at most one handler per message key at a time (per-key order; different keys run up to
 *                `concurrency` at once). True replay from an offset needs the Kafka adapter; RabbitMQ streams
 *                (x-queue-type: stream) are NOT used here.
 *   Each queue/log queue gets x-dead-letter-exchange `trellis.dlx`, x-dead-letter-routing-key = its own name, and a
 *   durable quorum queue `<queue>.dlq` bound to that key. opts.queueType "classic" swaps quorum for classic queues.
 *   Prefetch (basic.qos, per consumer) = concurrency. One channel per subscription, one confirm-mode publish channel.
 * Messages: message-id = id, delivery-mode 2 (persistent), content-type application/json, timestamp, headers as a string
 *   table; the key travels in header `x-trellis-key` (null key -> absent). On delivery, `attempt` = the larger of header
 *   `x-trellis-attempt` (set by the core when it re-publishes) and 1 + the x-death counts, plus quorum queues'
 *   x-delivery-count (or +1 when the broker marks it redelivered). Broker x-death / x-delivery-count headers and the key
 *   header are not passed on in `headers`; only string (and number) header values are.
 *
 * Protocol scope: TCP and TLS (amqps://, certificates verified by default, opts.tls.{ca,cert,key,passphrase}); SASL PLAIN
 * and EXTERNAL (TLS client certificate); connection.tune (frame-max, channel-max, heartbeat), heartbeats both ways with
 * dead-peer detection after two silent intervals; exchange/queue declare, queue.bind, basic.qos, basic.publish split by
 * frame-max, confirm.select with ack/nack (multiple flag) tracking, basic.consume/deliver/ack/nack/cancel, broker-side
 * consumer cancel (consumer_cancel_notify: re-declare and re-consume), connection.blocked/unblocked and channel.flow
 * (publishes wait), channel/connection close with reply codes surfaced, reconnect with jittered exponential backoff that
 * re-declares the topology and re-attaches every live subscription exactly once.
 * Safety: plaintext amqp:// only to a loopback host unless opts.allowPlaintext; the URL is logged with the password masked
 * and credentials never reach the log; inbound frames are validated (amqp-conn.js); frames above the negotiated frame-max
 * are refused; message bodies above opts.maxMessageBytes (16 MiB) are counted, dropped and nacked to the DLQ; at most
 * opts.maxPendingConfirms (1000) unconfirmed publishes, beyond that publish() waits (bounded by opts.publishTimeoutMs).
 * Limits: no SASL challenge mechanisms (AMQPLAIN, SCRAM), no streams/offset replay, no mandatory-publish unroutable
 * detection (a publish to a topic nobody subscribes is confirmed and dropped by the broker), no publisher-side
 * deduplication (at-least-once: a handler still running when its connection dies sees the message again).
 */
const crypto = require("node:crypto");
const netMod = require("node:net");
const { optionalLog } = require("../log");
const { isUnsafeKey } = require("../security");
const { Connection, ConnectionLost } = require("./amqp-conn");
const { AmqpError } = require("./amqp-codec");

const KEY_HEADER = "x-trellis-key";
const ATTEMPT_HEADER = "x-trellis-attempt";
const NAME_RE = /^[A-Za-z0-9_:-]+(?:\.[A-Za-z0-9_:-]+)*$/;
const MODES = new Set(["queue", "broadcast", "log"]);
const BROKER_HEADERS = /^x-(?:death|first-death-|last-death-|delivery-count)/;

/* ---------------- configuration ---------------- */
const isLoopback = h => h === "localhost" || h === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);

/** Parse an amqp:// or amqps:// URL (RabbitMQ URI spec: vhost is the URL-decoded path; query heartbeat, frame_max,
    channel_max, connection_timeout, auth_mechanism). */
function parseUrl(url) {
  let u;
  try { u = new URL(String(url)); } catch { throw new Error("bus amqp: invalid URL"); }
  if (u.protocol !== "amqp:" && u.protocol !== "amqps:") throw new Error("bus amqp: URL must start with amqp:// or amqps://");
  const tls = u.protocol === "amqps:";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host) throw new Error("bus amqp: URL has no host");
  const path = u.pathname || "";
  const q = k => { const v = u.searchParams.get(k); return v === null ? undefined : v; };
  const num = k => { const v = q(k); if (v === undefined) return undefined; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error(`bus amqp: bad ${k} in URL`); return n; };
  return {
    tls, host, port: u.port ? Number(u.port) : (tls ? 5671 : 5672),
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    vhost: path === "" || path === "/" ? "/" : decodeURIComponent(path.slice(1)),
    heartbeat: num("heartbeat"), frameMax: num("frame_max"), channelMax: num("channel_max"),
    connectTimeoutMs: num("connection_timeout"), mechanism: q("auth_mechanism") ? String(q("auth_mechanism")).toUpperCase() : undefined,
  };
}

/** The URL for logs: the password never appears. */
function maskUrl(p) {
  const user = p.username ? encodeURIComponent(p.username) + ":***@" : "";
  const h = p.host.includes(":") ? `[${p.host}]` : p.host;
  return `${p.tls ? "amqps" : "amqp"}://${user}${h}:${p.port}/${p.vhost === "/" ? "" : encodeURIComponent(p.vhost)}`;
}

function buildConfig(opts) {
  const p = parseUrl(opts.url || "amqp://127.0.0.1:5672");
  if (!p.tls && !isLoopback(p.host) && !opts.allowPlaintext) {
    throw new Error(`bus amqp: refusing plaintext amqp:// to non-loopback host ${p.host}; use amqps:// or set allowPlaintext`);
  }
  const t = opts.tls || {};
  const mechanism = String(opts.mechanism || p.mechanism || (p.tls && t.cert && !p.username && !opts.username ? "EXTERNAL" : "PLAIN")).toUpperCase();
  if (mechanism !== "PLAIN" && mechanism !== "EXTERNAL") throw new Error(`bus amqp: SASL mechanism ${mechanism} not supported (PLAIN or EXTERNAL)`);
  if (mechanism === "EXTERNAL" && !(p.tls && t.cert)) throw new Error("bus amqp: SASL EXTERNAL needs amqps:// and a client certificate (opts.tls.cert/key)");
  const pick = (a, b, d) => (a !== undefined ? a : b !== undefined ? b : d);
  const queueType = opts.queueType || "quorum";
  if (queueType !== "quorum" && queueType !== "classic") throw new Error("bus amqp: queueType must be quorum or classic");
  const prefix = opts.prefix || "trellis";
  if (!NAME_RE.test(prefix)) throw new Error("bus amqp: bad prefix");
  return {
    masked: maskUrl(p),
    conn: {
      host: p.host, port: p.port, vhost: p.vhost, mechanism,
      username: pick(opts.username, p.username, "guest"), password: pick(opts.password, p.password, "guest"),
      tls: p.tls ? {
        servername: netMod.isIP(p.host) ? undefined : (t.servername || p.host),
        ca: t.ca, cert: t.cert, key: t.key, passphrase: t.passphrase,
        rejectUnauthorized: t.rejectUnauthorized !== false, minVersion: "TLSv1.2",
      } : null,
      heartbeat: pick(opts.heartbeat, p.heartbeat, 30), frameMax: pick(opts.frameMax, p.frameMax, 131072),
      channelMax: pick(opts.channelMax, p.channelMax, 2047), connectTimeoutMs: pick(opts.connectTimeoutMs, p.connectTimeoutMs, 10000),
      maxMessageBytes: opts.maxMessageBytes || 16 * 1024 * 1024, connectionName: opts.connectionName || "trellis-bus",
      maxWriteBuffer: opts.maxWriteBuffer || 8 * 1024 * 1024,
    },
    insecureTls: p.tls && t.rejectUnauthorized === false,
    exchange: opts.exchange || prefix, dlx: opts.dlx || `${prefix}.dlx`, prefix, queueType,
    startTimeoutMs: opts.startTimeoutMs ?? 30000, publishTimeoutMs: opts.publishTimeoutMs ?? 10000,
    confirmTimeoutMs: opts.confirmTimeoutMs ?? 30000, stopTimeoutMs: opts.stopTimeoutMs ?? 10000,
    maxPendingConfirms: opts.maxPendingConfirms || 1000,
    reconnectBaseMs: (opts.reconnect && opts.reconnect.baseMs) || 250, reconnectMaxMs: (opts.reconnect && opts.reconnect.maxMs) || 15000,
  };
}

const backoff = (n, base, max) => { const d = Math.min(max, base * Math.pow(2, Math.min(n, 20))); return Math.round(d / 2 + Math.random() * d / 2); };
const withTimeout = (p, ms) => new Promise(res => { const t = setTimeout(res, ms); t.unref?.(); Promise.resolve(p).then(() => { clearTimeout(t); res(); }, () => { clearTimeout(t); res(); }); });
const errText = e => (e && e.message) || String(e);

function checkName(what, v) {
  if (typeof v !== "string" || v.length > 120 || !NAME_RE.test(v)) throw new TypeError(`bus amqp: bad ${what} ${JSON.stringify(String(v)).slice(0, 80)} (dot-separated words of A-Z a-z 0-9 _ - :)`);
}

/* ---------------- subscriptions ---------------- */
class Subscription {
  constructor(ad, topic, o) {
    this.ad = ad; this.topic = topic; this.mode = o.mode; this.group = o.group || "default";
    this.concurrency = o.concurrency; this.onMessage = o.onMessage;
    const c = ad.cfg;
    this.queueName = o.mode === "queue" ? `${c.prefix}.q.${this.group}.${topic}` : o.mode === "log" ? `${c.prefix}.log.${this.group}.${topic}` : null;
    this.dlKey = this.queueName || `${c.prefix}.b.${this.group}.${topic}`;
    if (Buffer.byteLength(this.dlKey) + 4 > 255) throw new TypeError("bus amqp: group + topic too long for a queue name");
    this.ch = null; this.tag = null; this.declaredQueue = null;
    this.active = 0; this.waiting = []; this.busyKeys = new Set(); this.inflight = new Set();
    this.closed = false; this.attaching = null; this.retryTimer = null; this.retries = 0;
  }

  attach(conn) {
    if (this.closed) return Promise.resolve();
    if (this.attaching) return this.attaching;
    this.attaching = this._attach(conn).finally(() => { this.attaching = null; });
    return this.attaching;
  }

  async _attach(conn) {
    if (this.ch && this.ch.open && this.ch.conn === conn) return; // already consuming on this connection: never twice
    const c = this.ad.cfg;
    const ch = await conn.openChannel();
    this.ch = ch;
    try {
      await ch.rpc("basic.qos", { prefetchSize: 0, prefetchCount: this.concurrency, global: false }, "basic.qos-ok");
      const typeArg = c.queueType === "quorum" ? { "x-queue-type": "quorum" } : {};
      await ch.rpc("queue.declare", { queue: `${this.dlKey}.dlq`, durable: true, arguments: typeArg }, "queue.declare-ok");
      await ch.rpc("queue.bind", { queue: `${this.dlKey}.dlq`, exchange: c.dlx, routingKey: this.dlKey, arguments: {} }, "queue.bind-ok");
      const dl = { "x-dead-letter-exchange": c.dlx, "x-dead-letter-routing-key": this.dlKey };
      let ok;
      if (this.mode === "broadcast") {
        ok = await ch.rpc("queue.declare", { queue: "", durable: false, exclusive: true, autoDelete: true, arguments: dl }, "queue.declare-ok");
      } else {
        const args = Object.assign({}, typeArg, dl, this.mode === "log" ? { "x-single-active-consumer": true } : {});
        ok = await ch.rpc("queue.declare", { queue: this.queueName, durable: true, arguments: args }, "queue.declare-ok");
      }
      const qn = ok.queue;
      if (typeof qn !== "string" || !qn || (this.queueName && qn !== this.queueName)) throw new AmqpError(406, "broker answered queue.declare with another queue name");
      await ch.rpc("queue.bind", { queue: qn, exchange: c.exchange, routingKey: this.topic, arguments: {} }, "queue.bind-ok");
      ch.on("deliver", d => this._onDeliver(ch, d));
      ch.on("cancel", t => this._onCancel(ch, t));
      const tag = `trellis.${crypto.randomBytes(8).toString("hex")}`;
      this.tag = tag;
      await ch.rpc("basic.consume", { queue: qn, consumerTag: tag, arguments: {} }, "basic.consume-ok");
      this.declaredQueue = qn;
      ch.on("closed", err => this._onChannelClosed(ch, err));
      if (!ch.open) throw new ConnectionLost("channel closed while subscribing");
      this.retries = 0;
      this.ad.log("info", "bus amqp: consuming", { topic: this.topic, mode: this.mode, queue: qn, prefetch: this.concurrency });
    } catch (e) {
      if (this.ch === ch) { this.ch = null; this.tag = null; }
      await ch.close().catch(() => {});
      throw e;
    }
  }

  _onChannelClosed(ch, err) {
    if (this.ch !== ch) return;
    this.ch = null; this.tag = null; this.waiting = []; // not-yet-started deliveries go back to the queue with the channel
    if (this.closed) return;
    const conn = this.ad.conn;
    if (err) this.ad.log("warn", "bus amqp: subscription channel closed", { topic: this.topic, error: errText(err) });
    if (conn && conn === ch.conn && conn.state === "open") this._scheduleRetry(); // else the reconnect re-attaches
  }

  _onCancel(ch, tag) {
    if (ch !== this.ch || tag !== this.tag) return;
    this.ad.log("warn", "bus amqp: broker cancelled the consumer (queue deleted or node failover); re-subscribing", { topic: this.topic, queue: this.declaredQueue });
    this.tag = null;
    ch.close().catch(() => {}); // the 'closed' handler schedules the re-declare + re-consume
  }

  _scheduleRetry() {
    if (this.closed || this.retryTimer) return;
    const d = backoff(this.retries++, this.ad.cfg.reconnectBaseMs, this.ad.cfg.reconnectMaxMs);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      const conn = this.ad.conn;
      if (this.closed || !conn || conn.state !== "open") return;
      this.attach(conn).catch(e => { this.ad.log("warn", "bus amqp: re-subscribe failed", { topic: this.topic, error: errText(e) }); this._scheduleRetry(); });
    }, d);
    this.retryTimer.unref?.();
  }

  _onDeliver(ch, d) {
    if (ch !== this.ch || this.closed || d.consumerTag !== this.tag) return; // left unacked: requeued when the channel closes
    if (d.oversized) {
      this.ad.log("warn", "bus amqp: message larger than maxMessageBytes dead-lettered", { topic: this.topic, bytes: d.bodySize });
      try { ch.nack(d.deliveryTag, false); } catch { /* gone */ }
      return;
    }
    this.waiting.push({ ch, d });
    if (this.waiting.length > this.concurrency * 4 + 16) { // the broker ignores our prefetch: drop the channel, messages requeue
      this.ad.log("warn", "bus amqp: broker exceeded the prefetch window; reopening the channel", { topic: this.topic });
      ch.close().catch(() => {});
      return;
    }
    this._pump();
  }

  _keyOf(d) { const h = d.props.headers; return h && typeof h[KEY_HEADER] === "string" ? h[KEY_HEADER] : ""; }

  _pump() {
    while (this.active < this.concurrency && this.waiting.length) {
      const i = this.mode === "log" ? this.waiting.findIndex(w => !this.busyKeys.has(this._keyOf(w.d))) : 0;
      if (i < 0) break;
      this._run(this.waiting.splice(i, 1)[0]);
    }
  }

  _run(w) {
    const { ch, d } = w;
    const key = this._keyOf(d);
    this.active++; if (this.mode === "log") this.busyKeys.add(key);
    let msg;
    try { msg = toMessage(d); } catch (e) { msg = null; }
    const p = (async () => {
      if (!msg) throw new Error("undecodable message");
      await this.onMessage(msg);
    })().then(() => {
      try { if (ch.open) ch.ack(d.deliveryTag); } catch { /* connection gone: the broker redelivers */ }
    }, e => {
      this.ad.log("warn", "bus amqp: handler failed; message dead-lettered", { topic: this.topic, id: msg && msg.id, attempt: msg && msg.attempt, error: errText(e) });
      try { if (ch.open) ch.nack(d.deliveryTag, false); } catch { /* gone */ }
    }).finally(() => {
      this.active--; this.busyKeys.delete(key); this.inflight.delete(p);
      if (ch === this.ch && !this.closed) this._pump();
    });
    this.inflight.add(p);
  }

  async close() {
    if (this.closed) return;
    this.closed = true; clearTimeout(this.retryTimer); this.retryTimer = null;
    this.ad.subs.delete(this);
    if (this.attaching) await withTimeout(this.attaching, 5000);
    const ch = this.ch;
    if (ch && ch.open && this.tag) await withTimeout(ch.rpc("basic.cancel", { consumerTag: this.tag, noWait: false }, "basic.cancel-ok"), 2000);
    this.waiting = [];
    await withTimeout(Promise.allSettled([...this.inflight]), this.ad.cfg.stopTimeoutMs);
    if (ch && ch.open) await ch.close().catch(() => {});
    this.ch = null; this.tag = null;
  }
}

/** The message handed to onMessage: {id, key, value, headers (strings only), attempt}. */
function toMessage(d) {
  const p = d.props || {}; const h = p.headers || {};
  const headers = {};
  for (const k of Object.keys(h)) {
    if (k === KEY_HEADER || BROKER_HEADERS.test(k) || isUnsafeKey(k)) continue;
    const v = h[k];
    if (typeof v === "string") headers[k] = v; else if (typeof v === "number" && Number.isFinite(v)) headers[k] = String(v);
  }
  let attempt = 1;
  const ha = Number(h[ATTEMPT_HEADER]);
  if (Number.isInteger(ha) && ha >= 1) attempt = ha;
  let deaths = 0;
  if (Array.isArray(h["x-death"])) for (const e of h["x-death"]) if (e && typeof e === "object" && Number.isInteger(e.count) && e.count > 0) deaths += e.count;
  attempt = Math.max(attempt, 1 + deaths);
  const dc = h["x-delivery-count"];
  if (Number.isInteger(dc) && dc > 0) attempt += dc; else if (d.redelivered) attempt += 1;
  return { id: typeof p.messageId === "string" ? p.messageId : "", key: typeof h[KEY_HEADER] === "string" ? h[KEY_HEADER] : null, value: d.body, headers, attempt };
}

/* ---------------- adapter ---------------- */
class AmqpAdapter {
  constructor(opts, logger) {
    this.cfg = buildConfig(opts || {});
    this.log = optionalLog(logger);
    this.state = "idle"; // idle | connecting | open | reconnecting | stopping | stopped
    this.conn = null; this.pub = null; this.subs = new Set(); this.waiters = [];
    this.attempt = 0; this.reconnects = 0; this.timer = null; this.lastError = null; this.stopping = false;
    if (this.cfg.insecureTls) this.log("warn", "bus amqp: TLS certificate verification is OFF (tls.rejectUnauthorized=false)", { url: this.cfg.masked });
  }

  _kick() { const w = this.waiters; this.waiters = []; for (const f of w) f(); }
  _wait(ms) { return new Promise(res => { const t = setTimeout(done, Math.max(1, ms)); t.unref?.(); function done() { clearTimeout(t); res(); } this.waiters.push(done); }); }

  async start() {
    if (this.state !== "idle" && this.state !== "stopped") return this._startP;
    this.stopping = false; this.state = "connecting";
    this._startP = (async () => {
      const t0 = Date.now();
      for (let n = 0; ; n++) {
        try { await this._connectOnce(); return; } catch (e) {
          this.lastError = errText(e);
          const fatal = e instanceof AmqpError && [402, 403, 406, 530, 540].includes(e.code);
          if (fatal || this.stopping || Date.now() - t0 >= this.cfg.startTimeoutMs) {
            this.state = "stopped";
            this.log("error", "bus amqp: could not connect", { url: this.cfg.masked, error: this.lastError });
            throw e;
          }
          this.log("warn", "bus amqp: connect failed; retrying", { url: this.cfg.masked, error: this.lastError });
          await new Promise(r => setTimeout(r, Math.min(backoff(n, this.cfg.reconnectBaseMs, this.cfg.reconnectMaxMs), Math.max(1, this.cfg.startTimeoutMs - (Date.now() - t0)))));
        }
      }
    })();
    return this._startP;
  }

  _connectOnce() {
    const p = this._connect();
    this._connP = p; p.catch(() => {}).finally(() => { if (this._connP === p) this._connP = null; });
    return p;
  }

  async _connect() {
    const conn = new Connection(this.cfg.conn);
    await conn.open();
    if (this.stopping) { await conn.close(); throw new ConnectionLost("adapter stopping"); }
    conn.on("close", err => this._onConnClose(conn, err));
    conn.on("blocked", reason => { this.log("warn", "bus amqp: broker blocked publishing (resource alarm)", { reason }); this._kick(); });
    conn.on("unblocked", () => { this.log("info", "bus amqp: broker unblocked publishing"); this._kick(); });
    conn.on("drain", () => this._kick());
    this.conn = conn;
    try { await this._openPub(conn); } catch (e) { if (this.conn === conn) this.conn = null; await conn.close().catch(() => {}); throw e; }
    const sp = conn.serverProperties || {};
    this.log("info", "bus amqp: connected", { url: this.cfg.masked, server: `${bufStr(sp.product)} ${bufStr(sp.version)}`.trim(), heartbeat: conn.heartbeat, frameMax: conn.frameMax });
    this.state = "open"; this.attempt = 0; this._kick();
    for (const s of [...this.subs]) {
      try { await s.attach(conn); } catch (e) {
        if (conn.state !== "open") break;
        this.log("warn", "bus amqp: re-subscribe failed", { topic: s.topic, error: errText(e) }); s._scheduleRetry();
      }
    }
  }

  /** Declare the exchanges and open the confirm-mode publish channel. */
  async _openPub(conn) {
    const ch = await conn.openChannel();
    const c = this.cfg;
    try {
      await ch.rpc("exchange.declare", { exchange: c.exchange, type: "topic", durable: true, arguments: {} }, "exchange.declare-ok");
      await ch.rpc("exchange.declare", { exchange: c.dlx, type: "direct", durable: true, arguments: {} }, "exchange.declare-ok");
      await ch.rpc("confirm.select", { noWait: false }, "confirm.select-ok");
    } catch (e) { await ch.close().catch(() => {}); throw e; }
    ch.seq = 0; ch.pending = new Map();
    ch.on("ack", a => this._settle(ch, a.deliveryTag, a.multiple, null));
    ch.on("nack", a => this._settle(ch, a.deliveryTag, a.multiple, Object.assign(new Error("broker refused the message (basic.nack)"), { code: "AMQP_NACK" })));
    ch.on("flow", () => this._kick());
    ch.on("return", r => this.log("warn", "bus amqp: message returned by the broker", { routingKey: r.routingKey, replyCode: r.replyCode }));
    ch.on("closed", err => {
      const lost = err || new ConnectionLost("publish channel closed");
      for (const p of ch.pending.values()) { clearTimeout(p.timer); p.reject(lost); }
      ch.pending.clear();
      if (this.pub === ch) this.pub = null;
      this._kick();
      if (err && conn === this.conn && conn.state === "open" && !this.stopping) {
        this.log("warn", "bus amqp: publish channel closed by the broker; reopening", { error: errText(err) });
        this._openPub(conn).catch(e => { this.log("warn", "bus amqp: reopening the publish channel failed; reconnecting", { error: errText(e) }); conn._fail(e); });
      }
    });
    this.pub = ch;
  }

  _settle(ch, tag, multiple, err) {
    if (tag > ch.seq) { this.log("warn", "bus amqp: broker confirmed an unknown delivery tag", { tag }); return; }
    const done = (seq, p) => { clearTimeout(p.timer); ch.pending.delete(seq); if (err) p.reject(err); else p.resolve(); };
    if (multiple) {
      for (const [seq, p] of ch.pending) { if (tag !== 0 && seq > tag) break; done(seq, p); }
    } else {
      const p = ch.pending.get(tag); if (p) done(tag, p);
    }
    this._kick();
  }

  _onConnClose(conn, err) {
    if (conn !== this.conn) return;
    this.conn = null; this.pub = null;
    if (this.stopping) { this._kick(); return; }
    this.lastError = err ? errText(err) : "connection closed";
    this.log("warn", "bus amqp: connection lost; reconnecting", { url: this.cfg.masked, error: this.lastError });
    this.state = "reconnecting"; this._kick();
    this._scheduleReconnect();
  }

  _scheduleReconnect() {
    if (this.timer || this.stopping) return;
    const d = backoff(this.attempt++, this.cfg.reconnectBaseMs, this.cfg.reconnectMaxMs);
    this.timer = setTimeout(async () => {
      this.timer = null;
      if (this.stopping) return;
      try { await this._connectOnce(); this.reconnects++; this.log("info", "bus amqp: reconnected", { url: this.cfg.masked, reconnects: this.reconnects }); } catch (e) {
        this.lastError = errText(e);
        this.log("warn", "bus amqp: reconnect failed", { url: this.cfg.masked, error: this.lastError });
        this._scheduleReconnect();
      }
    }, d);
    this.timer.unref?.();
  }

  /** The publish channel when a publish may go out now (connected, not blocked, flow on, a confirm slot free, socket
      buffer below its cap), else null. Checked and used without an await in between, so slots cannot be over-booked. */
  _pubReady() {
    const c = this.conn, ch = this.pub;
    if (this.state === "stopped" || this.state === "idle") throw new Error("bus amqp: adapter is not started");
    if (this.stopping && !(c && c.state === "open")) throw new ConnectionLost("bus amqp: adapter is stopping");
    return c && c.state === "open" && ch && ch.open && !c.blocked && ch.flowActive && ch.pending.size < this.cfg.maxPendingConfirms && !c.needDrain ? ch : null;
  }

  _notReadyReason() {
    const c = this.conn, ch = this.pub;
    return !c || c.state !== "open" ? "not connected" : c.blocked ? "broker blocked publishing" : !ch || !ch.open ? "publish channel not open" : !ch.flowActive ? "channel flow paused" : c.needDrain ? "socket write buffer full" : "too many unconfirmed publishes";
  }

  async publish(topic, value, meta = {}) {
    checkName("topic", topic);
    if (!Buffer.isBuffer(value)) throw new TypeError("bus amqp: value must be a Buffer");
    if (value.length > this.cfg.conn.maxMessageBytes) throw new RangeError("bus amqp: message larger than maxMessageBytes");
    const { key = null, id, headers = {} } = meta || {};
    if (typeof id !== "string" || !id || Buffer.byteLength(id) > 255) throw new TypeError("bus amqp: id must be a non-empty string of at most 255 bytes");
    const table = {};
    for (const [k, v] of Object.entries(headers || {})) {
      if (typeof v !== "string") throw new TypeError(`bus amqp: header ${k} must be a string`);
      if (!k || Buffer.byteLength(k) > 255 || isUnsafeKey(k)) throw new TypeError("bus amqp: bad header name");
      table[k] = v;
    }
    if (key !== null && key !== undefined) table[KEY_HEADER] = String(key);
    const deadline = Date.now() + this.cfg.publishTimeoutMs;
    let ch;
    while (!(ch = this._pubReady())) {
      const left = deadline - Date.now();
      if (left <= 0) throw Object.assign(new Error(`bus amqp: publish timed out (${this._notReadyReason()})`), { code: "AMQP_PUBLISH_TIMEOUT" });
      await this._wait(left);
    }
    const seq = ++ch.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (ch.pending.delete(seq)) { reject(Object.assign(new Error("bus amqp: no publisher confirm in time"), { code: "AMQP_CONFIRM_TIMEOUT" })); this._kick(); }
      }, this.cfg.confirmTimeoutMs);
      timer.unref?.();
      ch.pending.set(seq, { resolve, reject, timer });
      try {
        ch.publish(this.cfg.exchange, topic, { contentType: "application/json", deliveryMode: 2, messageId: id, timestamp: Math.floor(Date.now() / 1000), headers: table }, value);
      } catch (e) { clearTimeout(timer); ch.pending.delete(seq); reject(e); }
    });
  }

  async subscribe(topic, o = {}) {
    if (this.state === "idle" || this.state === "stopped" || this.stopping) throw new Error("bus amqp: call start() before subscribe()");
    checkName("topic", topic);
    const mode = o.mode || "queue";
    if (!MODES.has(mode)) throw new TypeError("bus amqp: mode must be queue, broadcast or log");
    if (mode !== "broadcast" || o.group !== undefined) checkName("group", o.group);
    const concurrency = o.concurrency === undefined ? 1 : o.concurrency;
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 65535) throw new TypeError("bus amqp: concurrency must be an integer 1..65535");
    if (typeof o.onMessage !== "function") throw new TypeError("bus amqp: onMessage must be a function");
    const sub = new Subscription(this, topic, { mode, group: o.group, concurrency, onMessage: o.onMessage });
    this.subs.add(sub);
    const conn = this.conn;
    if (this.state === "open" && conn && conn.state === "open") {
      try { await sub.attach(conn); } catch (e) {
        if (e instanceof AmqpError) { sub.closed = true; this.subs.delete(sub); throw e; } // the broker refused the topology
        // connection trouble: the reconnect attaches it
      }
    }
    return { close: () => sub.close() };
  }

  async stop() {
    if (this.state === "idle" || this.state === "stopped") return;
    this.stopping = true; this.state = "stopping";
    clearTimeout(this.timer); this.timer = null; this._kick();
    if (this._startP) await withTimeout(this._startP, this.cfg.stopTimeoutMs);
    if (this._connP) await withTimeout(this._connP, this.cfg.stopTimeoutMs); // a reconnect in progress finishes first
    await Promise.allSettled([...this.subs].map(s => s.close()));
    const until = Date.now() + this.cfg.stopTimeoutMs;
    while (this.pub && this.pub.pending.size && Date.now() < until) await this._wait(until - Date.now());
    const conn = this.conn;
    if (conn) await conn.close().catch(() => {});
    this.conn = null; this.pub = null; this.state = "stopped"; this._kick();
    this.log("info", "bus amqp: stopped", { url: this.cfg.masked });
  }

  health() {
    const c = this.conn, ch = this.pub;
    const ok = this.state === "open" && !!c && c.state === "open" && !c.blocked && !!ch && ch.open;
    return {
      ok,
      detail: {
        adapter: "amqp", url: this.cfg.masked, state: this.state, blocked: !!(c && c.blocked),
        pendingConfirms: ch ? ch.pending.size : 0, subscriptions: this.subs.size,
        consuming: [...this.subs].filter(s => s.ch && s.ch.open && s.tag).length,
        reconnects: this.reconnects, heartbeat: c ? c.heartbeat : null, lastError: this.lastError,
      },
    };
  }
}

const bufStr = v => (Buffer.isBuffer(v) ? v.toString("utf8") : typeof v === "string" ? v : "");

function create(opts, { logger } = {}) { return new AmqpAdapter(opts, logger); }

/** The bus settings (src/bus/config.js) → this adapter's options (buildConfig); name is the connection name the bus picks. */
function optionsFrom(cfg, { name }) {
  const a = cfg.amqp || {};
  return { url: a.url, allowPlaintext: a.allowPlaintext === true, tls: a.ca ? { ca: a.ca } : undefined, maxMessageBytes: cfg.maxMessageBytes,
    connectionName: name, stopTimeoutMs: 5000 };
}
/** The health detail fields the bus shows (never url, which is masked anyway, or nested objects). */
const healthKeys = Object.freeze(["state", "blocked", "reconnects", "pendingConfirms", "subscriptions", "consuming", "lastError"]);

// brokerDeadLetters: the last failed attempt is refused and RabbitMQ moves the message to "<queue>.dlq" itself
module.exports = { create, optionsFrom, healthKeys, brokerDeadLetters: true, parseUrl, maskUrl, buildConfig, toMessage, KEY_HEADER, ATTEMPT_HEADER };
