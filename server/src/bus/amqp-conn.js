"use strict";
/**
 * One AMQP 0-9-1 connection for the RabbitMQ bus adapter (bus/amqp.js): TCP or TLS socket, the connection handshake
 * (start / start-ok with SASL PLAIN or EXTERNAL / tune / tune-ok / open), heartbeats both ways with dead-peer detection,
 * channels with ordered synchronous RPCs, content assembly (method + header + body frames) with a size cap, publisher
 * confirm and delivery events, connection.blocked / unblocked, and clean close in both directions. It does not reconnect:
 * the adapter makes a new Connection after 'close'.
 *
 * Inbound validation (the broker is an outside party): frame type / size / frame-end (codec FrameReader), channel numbers
 * (only channels this side opened, never above the negotiated channel-max), method class per channel (connection class on
 * channel 0 only), content frames only after a content-bearing method, body sizes adding up to the header's size. Any
 * violation closes the connection with the spec reply code (501 / 502 / 503 / 504 / 505) and emits 'close' with the error.
 */
const net = require("node:net");
const tls = require("node:tls");
const { EventEmitter } = require("node:events");
const C = require("./amqp-codec");
const { AmqpError } = C;

const CLIENT_FRAME_MAX = 131072;
const CLIENT_CHANNEL_MAX = 2047;

/** Error for a broken / lost connection (not a broker reply). */
class ConnectionLost extends Error {
  constructor(msg, cause) { super(msg); this.name = "ConnectionLost"; this.code = "AMQP_CONNECTION_LOST"; if (cause) this.cause = cause; }
}

class Channel extends EventEmitter {
  constructor(conn, id) {
    super();
    this.conn = conn; this.id = id; this.open = false; this.closing = false;
    this.rpcQueue = []; // [{expect:Set<name>, resolve, reject}] in send order
    this.content = null; // content being assembled {method, header, chunks, got, oversized}
    this.flowActive = true;
    this.closeError = null;
  }
  /** Send a method that the broker answers synchronously; replies are matched in order. */
  rpc(name, args, expect) {
    if (!this.open && name !== "channel.open") return Promise.reject(this.closeError || new ConnectionLost("channel is closed"));
    return new Promise((resolve, reject) => {
      this.rpcQueue.push({ expect: new Set([].concat(expect)), resolve, reject, name });
      try { this.conn.sendMethod(this.id, name, args); } catch (e) { this.rpcQueue.pop(); reject(e); }
    });
  }
  send(name, args) { if (this.open) this.conn.sendMethod(this.id, name, args); }
  publish(exchange, routingKey, props, body) {
    const fm = this.conn.frameMax;
    const parts = [C.methodFrame(this.id, "basic.publish", { exchange, routingKey }), C.headerFrame(this.id, body.length, props), ...C.bodyFrames(this.id, body, fm)];
    this.conn.write(Buffer.concat(parts)); // one write: frames of one message never interleave with other methods
  }
  ack(tag) { this.send("basic.ack", { deliveryTag: tag, multiple: false }); }
  nack(tag, requeue) { this.send("basic.nack", { deliveryTag: tag, multiple: false, requeue: !!requeue }); }
  /** Close from this side: channel.close, wait for close-ok (bounded). */
  async close(timeoutMs = 2000) {
    if (!this.open || this.closing) return;
    this.closing = true;
    const done = new Promise(res => { this.once("closed", res); });
    try { this.conn.sendMethod(this.id, "channel.close", { replyCode: 200, replyText: "bye", classId: 0, methodId: 0 }); } catch { /* socket gone */ }
    const t = setTimeout(() => this._closed(new ConnectionLost("channel close timed out")), timeoutMs); t.unref?.();
    await done; clearTimeout(t);
  }
  _closed(err) {
    if (!this.open && !this.closing && this.closeError) return;
    const wasOpen = this.open || this.closing;
    this.open = false; this.closing = false; this.closeError = err || new ConnectionLost("channel closed");
    const q = this.rpcQueue; this.rpcQueue = [];
    for (const r of q) r.reject(this.closeError);
    this.conn.channels.delete(this.id);
    if (wasOpen) this.emit("closed", err || null);
  }
  /** One method frame for this channel (already decoded). */
  _onMethod(m) {
    if (this.content) throw new AmqpError(505, `method ${m.name} while a content body was expected`, m.classId, m.methodId);
    const n = m.name;
    if (C.CONTENT_METHODS.has(n)) {
      if (n === "basic.publish") throw new AmqpError(503, "basic.publish from the broker", m.classId, m.methodId);
      this.content = { method: m, header: null, chunks: [], got: 0, oversized: false };
      return;
    }
    if (n === "channel.close") {
      const err = new AmqpError(m.args.replyCode, m.args.replyText, m.args.classId, m.args.methodId);
      try { this.conn.sendMethod(this.id, "channel.close-ok", {}); } catch { /* gone */ }
      if (this.closing) this.conn.lateCloseOk.add(this.id); // both sides closed at once: the broker's close-ok still comes
      this._closed(err); return;
    }
    if (n === "channel.close-ok" && this.closing) { this._closed(null); return; }
    if (n === "channel.flow") {
      this.flowActive = m.args.active; this.conn.sendMethod(this.id, "channel.flow-ok", { active: m.args.active });
      this.emit("flow", m.args.active); return;
    }
    if (n === "basic.ack" || n === "basic.nack") { this.emit(n === "basic.ack" ? "ack" : "nack", m.args); return; }
    if (n === "basic.cancel") { // consumer cancel notification (RabbitMQ consumer_cancel_notify)
      if (!m.args.noWait) this.conn.sendMethod(this.id, "basic.cancel-ok", { consumerTag: m.args.consumerTag });
      this.emit("cancel", m.args.consumerTag); return;
    }
    const head = this.rpcQueue[0];
    if (head && head.expect.has(n)) { this.rpcQueue.shift(); head.resolve(m.args); return; }
    throw new AmqpError(505, `unexpected ${n} on channel ${this.id}`, m.classId, m.methodId);
  }
  _onHeader(payload) {
    const c = this.content;
    if (!c || c.header) throw new AmqpError(505, `content header without a content method on channel ${this.id}`);
    const h = C.decodeHeader(payload);
    if (h.classId !== c.method.classId) throw new AmqpError(505, "content header class does not match its method");
    c.header = h;
    if (h.bodySize > this.conn.maxMessageBytes) c.oversized = true; // bodies are counted and dropped, never buffered
    if (h.bodySize === 0) this._contentDone();
  }
  _onBody(payload) {
    const c = this.content;
    if (!c || !c.header) throw new AmqpError(505, `body frame without a content header on channel ${this.id}`);
    c.got += payload.length;
    if (c.got > c.header.bodySize) throw new AmqpError(505, "body frames exceed the announced body size");
    if (!c.oversized) c.chunks.push(Buffer.from(payload));
    if (c.got === c.header.bodySize) this._contentDone();
  }
  _contentDone() {
    const c = this.content; this.content = null;
    const msg = Object.assign({}, c.method.args, { props: c.header.props, bodySize: c.header.bodySize, body: c.oversized ? null : Buffer.concat(c.chunks), oversized: c.oversized });
    if (c.method.name === "basic.deliver") this.emit("deliver", msg); else this.emit("return", msg);
  }
}

/**
 * cfg: {host, port, tls (null | tls.connect options), vhost, mechanism: "PLAIN"|"EXTERNAL", username, password,
 *       heartbeat (s), frameMax, channelMax, connectTimeoutMs, maxMessageBytes, connectionName, maxWriteBuffer}
 * Events: 'close' (err|null), 'blocked' (reason), 'unblocked'.
 */
class Connection extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = cfg; this.socket = null; this.state = "new";
    this.reader = new C.FrameReader(C.FRAME_MIN_SIZE + 4096); // pre-tune: small frames only
    this.channels = new Map(); this.nextChannel = 1; this.lateCloseOk = new Set();
    this.frameMax = C.FRAME_MIN_SIZE; this.channelMax = CLIENT_CHANNEL_MAX; this.heartbeat = 0;
    this.maxMessageBytes = cfg.maxMessageBytes || 16 * 1024 * 1024;
    this.lastRecv = Date.now(); this.lastSent = Date.now();
    this.hbTimer = null; this.serverProperties = null; this.blocked = false; this.closeErr = null;
    this._hs = null; this._closeOk = null;
  }

  /** Connect and finish the handshake; resolves when connection.open-ok arrives. */
  open() {
    return new Promise((resolve, reject) => {
      const c = this.cfg;
      this._hs = { resolve, reject };
      const onConnect = () => { this.state = "handshake"; this.write(C.PROTOCOL_HEADER); };
      const sock = c.tls ? tls.connect(Object.assign({ host: c.host, port: c.port }, c.tls), onConnect) : net.connect({ host: c.host, port: c.port }, onConnect);
      this.socket = sock; sock.setNoDelay(true);
      const to = setTimeout(() => this._fail(new ConnectionLost(`handshake did not finish within ${c.connectTimeoutMs} ms`)), c.connectTimeoutMs || 10000);
      to.unref?.(); this._hsTimer = to;
      sock.on("data", d => this._onData(d));
      sock.on("error", e => this._fail(new ConnectionLost(`socket error: ${e.code || e.message}`, e)));
      sock.on("close", () => this._fail(this.state === "handshake" ? new ConnectionLost("broker closed the connection during the handshake (bad credentials, vhost or protocol?)") : new ConnectionLost("connection closed by peer")));
      sock.on("drain", () => this.emit("drain"));
    });
  }

  write(buf) {
    if (!this.socket || this.socket.destroyed || this.state === "closed") throw new ConnectionLost("connection is closed");
    this.lastSent = Date.now(); this.socket.write(buf);
  }
  get needDrain() { return !!(this.socket && this.socket.writableLength > (this.cfg.maxWriteBuffer || 8 * 1024 * 1024)); }
  sendMethod(ch, name, args) { this.write(C.methodFrame(ch, name, args)); }

  async openChannel() {
    if (this.state !== "open") throw new ConnectionLost("connection is not open");
    let id = null;
    for (let i = 0; i < this.channelMax; i++) {
      const cand = ((this.nextChannel - 1 + i) % this.channelMax) + 1;
      if (!this.channels.has(cand) && !this.lateCloseOk.has(cand)) { id = cand; break; }
    }
    if (id === null) throw new AmqpError(504, "no free channel numbers");
    this.nextChannel = id + 1;
    const ch = new Channel(this, id); this.channels.set(id, ch);
    await ch.rpc("channel.open", {}, "channel.open-ok");
    ch.open = true;
    return ch;
  }

  /** Close from this side: connection.close 200, wait for close-ok (bounded), end the socket. */
  async close(timeoutMs = 2000) {
    if (this.state === "closed") return;
    if (this.state !== "open") { this._fail(null); return; }
    this.state = "closing";
    const ok = new Promise(res => { this._closeOk = res; });
    try { this.sendMethod(0, "connection.close", { replyCode: 200, replyText: "shutdown", classId: 0, methodId: 0 }); } catch { /* gone */ }
    const t = setTimeout(() => this._closeOk && this._closeOk(), timeoutMs); t.unref?.();
    await ok; clearTimeout(t);
    this._fail(null);
  }

  /** Close the connection because of a protocol error by the broker: send connection.close with the code, then drop it. */
  _protocolError(err) {
    if (this.state === "closed") return;
    try { if (this.socket && !this.socket.destroyed) this.socket.write(C.methodFrame(0, "connection.close", { replyCode: err.code >= 300 ? err.code : 541, replyText: err.replyText || err.message, classId: err.classId || 0, methodId: err.methodId || 0 })); } catch { /* gone */ }
    this._fail(err);
  }

  _fail(err) {
    if (this.state === "closed") return;
    const prev = this.state; this.state = "closed"; this.closeErr = err;
    clearTimeout(this._hsTimer); clearInterval(this.hbTimer);
    if (this.socket) { this.socket.end(); const s = this.socket; setTimeout(() => s.destroy(), 200).unref?.(); }
    const lost = err || new ConnectionLost("connection closed");
    for (const ch of [...this.channels.values()]) ch._closed(lost);
    if (this._hs) { const h = this._hs; this._hs = null; h.reject(lost); }
    if (this._closeOk) { const f = this._closeOk; this._closeOk = null; f(); }
    if (prev !== "new" && prev !== "handshake") this.emit("close", err || null);
  }

  _onData(d) {
    this.lastRecv = Date.now();
    let frames;
    try { frames = this.reader.push(d); } catch (e) { this._protocolError(e); return; }
    for (const f of frames) {
      if (this.state === "closed") return;
      try { this._onFrame(f); } catch (e) {
        if (e instanceof AmqpError) this._protocolError(e); else this._protocolError(new AmqpError(541, e.message));
        return;
      }
    }
  }

  _onFrame(f) {
    if (f.type === C.FRAME_HEARTBEAT) return;
    if (f.channel === 0) {
      if (f.type !== C.FRAME_METHOD) throw new AmqpError(503, "content frame on channel 0");
      const m = C.decodeMethod(f.payload);
      if (m.classId !== 10) throw new AmqpError(503, `${m.name} on channel 0`, m.classId, m.methodId);
      return this._onConnectionMethod(m);
    }
    if (f.channel > this.channelMax) throw new AmqpError(504, `frame on channel ${f.channel} above channel-max ${this.channelMax}`);
    const ch = this.channels.get(f.channel);
    if (!ch && this.lateCloseOk.has(f.channel) && f.type === C.FRAME_METHOD && C.decodeMethod(f.payload).name === "channel.close-ok") { this.lateCloseOk.delete(f.channel); return; }
    if (!ch) throw new AmqpError(504, `frame on channel ${f.channel}, which is not open`);
    if (f.type === C.FRAME_METHOD) {
      const m = C.decodeMethod(f.payload);
      if (m.classId === 10) throw new AmqpError(503, `${m.name} on channel ${f.channel}`, m.classId, m.methodId);
      ch._onMethod(m);
    } else if (f.type === C.FRAME_HEADER) ch._onHeader(f.payload);
    else ch._onBody(f.payload);
  }

  _onConnectionMethod(m) {
    const a = m.args, c = this.cfg;
    switch (m.name) {
      case "connection.start": {
        if (this.state !== "handshake" || this.serverProperties) throw new AmqpError(503, "unexpected connection.start");
        if (a.versionMajor !== 0 || a.versionMinor !== 9) throw new AmqpError(540, `broker speaks AMQP ${a.versionMajor}-${a.versionMinor}`);
        this.serverProperties = a.serverProperties;
        const mechs = a.mechanisms.toString("utf8").split(" ").filter(Boolean);
        if (!mechs.includes(c.mechanism)) {
          this._fail(new AmqpError(403, `broker does not offer SASL ${c.mechanism} (offers ${mechs.join(", ")})`)); return;
        }
        const response = c.mechanism === "PLAIN" ? Buffer.concat([Buffer.from([0]), Buffer.from(c.username || "", "utf8"), Buffer.from([0]), Buffer.from(c.password || "", "utf8")]) : Buffer.alloc(0);
        this.sendMethod(0, "connection.start-ok", {
          clientProperties: {
            product: "trellis-sync-server", platform: `Node.js ${process.version}`, information: "Trellis event bus (AMQP 0-9-1)",
            connection_name: c.connectionName || "trellis",
            capabilities: { publisher_confirms: true, "basic.nack": true, consumer_cancel_notify: true, "connection.blocked": true, authentication_failure_close: true, exchange_exchange_bindings: true },
          },
          mechanism: c.mechanism, response, locale: "en_US",
        });
        return;
      }
      case "connection.secure": throw new AmqpError(540, "SASL challenge not supported (use PLAIN or EXTERNAL)", 10, 20);
      case "connection.tune": {
        if (this.state !== "handshake" || !this.serverProperties) throw new AmqpError(503, "unexpected connection.tune");
        const pick = (server, client) => (server === 0 ? client : client === 0 ? server : Math.min(server, client));
        const fm = pick(a.frameMax, c.frameMax || CLIENT_FRAME_MAX);
        if (fm < C.FRAME_MIN_SIZE) throw new AmqpError(530, `broker frame-max ${a.frameMax} below the protocol minimum`);
        const chMax = pick(a.channelMax, c.channelMax || CLIENT_CHANNEL_MAX);
        const hb = c.heartbeat === 0 ? 0 : (a.heartbeat === 0 ? (c.heartbeat ?? 30) : Math.min(a.heartbeat, c.heartbeat ?? 30));
        this.frameMax = fm; this.channelMax = Math.min(chMax, 65535); this.heartbeat = hb;
        this.reader.maxFrame = fm;
        this.sendMethod(0, "connection.tune-ok", { channelMax: this.channelMax, frameMax: fm, heartbeat: hb });
        this._startHeartbeat();
        this.sendMethod(0, "connection.open", { virtualHost: c.vhost || "/" });
        return;
      }
      case "connection.open-ok": {
        if (this.state !== "handshake") throw new AmqpError(503, "unexpected connection.open-ok");
        this.state = "open"; clearTimeout(this._hsTimer);
        const h = this._hs; this._hs = null; h.resolve(); return;
      }
      case "connection.close": {
        const err = new AmqpError(a.replyCode, a.replyText, a.classId, a.methodId);
        try { this.sendMethod(0, "connection.close-ok", {}); } catch { /* gone */ }
        this._fail(err); return;
      }
      case "connection.close-ok": if (this._closeOk) { const f = this._closeOk; this._closeOk = null; f(); } return;
      case "connection.blocked": this.blocked = true; this.emit("blocked", a.reason); return;
      case "connection.unblocked": this.blocked = false; this.emit("unblocked"); return;
      default: throw new AmqpError(503, `unexpected ${m.name}`, m.classId, m.methodId);
    }
  }

  /** Heartbeats (spec 4.2.7): send one when nothing was sent for half the interval; the peer is dead after two silent intervals. */
  _startHeartbeat() {
    if (!this.heartbeat) return;
    const ms = this.heartbeat * 1000;
    this.lastRecv = Date.now();
    this.hbTimer = setInterval(() => {
      const now = Date.now();
      if (now - this.lastRecv > 2 * ms) { this._fail(new ConnectionLost(`no data from the broker for ${now - this.lastRecv} ms (heartbeat ${this.heartbeat} s): peer is dead`)); return; }
      if (now - this.lastSent >= ms / 2) { try { this.write(C.HEARTBEAT_FRAME); } catch { /* closing */ } }
    }, Math.max(100, Math.floor(ms / 4)));
    this.hbTimer.unref?.();
  }
}

module.exports = { Connection, Channel, ConnectionLost, CLIENT_FRAME_MAX, CLIENT_CHANNEL_MAX };
