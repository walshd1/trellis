"use strict";
/** One Kafka broker connection for the bus adapter: TCP or TLS (certificates verified by default), length-prefixed
 *  frames with correlation ids, per-request timeouts, ApiVersions negotiation, SASL PLAIN / SCRAM (SaslHandshake v1 +
 *  SaslAuthenticate). The broker is an outside party: a frame larger than maxFrameBytes, a negative size, an unknown
 *  correlation id or a body that does not decode drops the connection and fails every pending request.
 *  Credentials never appear in errors or log fields. */
const net = require("node:net");
const tls = require("node:tls");
const { EventEmitter } = require("node:events");
const { APIS, ERR, KafkaError, encodeRequest, decodeResponse, errName } = require("./kafka-protocol");
const { KafkaProtocolError } = require("./kafka-codec");
const { plainInitial, scramClient, MECHS } = require("./kafka-sasl");

class KafkaConnectionError extends Error {
  constructor(msg, code = "KAFKA_CONNECTION") { super(msg); this.name = "KafkaConnectionError"; this.code = code; this.retriable = code !== "KAFKA_INSECURE" && code !== "KAFKA_UNSUPPORTED_VERSION" && code !== "KAFKA_SASL"; }
}

function isLoopback(host) {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

/** Policy: a non-loopback broker needs TLS and authentication (SASL or a client certificate) unless allowPlaintext. */
function checkTransportPolicy(host, cfg) {
  if (cfg.allowPlaintext || isLoopback(host)) return;
  const tlsOn = !!cfg.tls;
  const authed = !!cfg.sasl || !!(cfg.tls && typeof cfg.tls === "object" && cfg.tls.cert && cfg.tls.key);
  if (!tlsOn || !authed) {
    throw new KafkaConnectionError(`refusing ${tlsOn ? "unauthenticated" : "plaintext"} connection to non-loopback broker ${host} (set TLS and SASL, or allowPlaintext)`, "KAFKA_INSECURE");
  }
}

class Connection extends EventEmitter {
  /** cfg: { host, port, clientId, tls, sasl, requestTimeoutMs, connectTimeoutMs, maxFrameBytes, allowPlaintext, log } */
  constructor(cfg) {
    super();
    this.cfg = cfg; this.host = cfg.host; this.port = cfg.port;
    this.socket = null; this.pending = new Map(); this.corr = 0;
    this.chunks = []; this.have = 0; this.closed = false; this.versions = null;
  }
  get alive() { return !!this.socket && !this.closed; }

  async connect() {
    checkTransportPolicy(this.host, this.cfg);
    const sock = await new Promise((resolve, reject) => {
      const t = this.cfg.tls;
      const opts = { host: this.host, port: this.port };
      let s;
      if (t) {
        const o = typeof t === "object" ? t : {};
        Object.assign(opts, { ca: o.ca, cert: o.cert, key: o.key, rejectUnauthorized: o.rejectUnauthorized !== false, minVersion: "TLSv1.2" });
        const sni = o.servername || (net.isIP(this.host) ? undefined : this.host);
        if (sni) opts.servername = sni;
        s = tls.connect(opts);
      } else s = net.connect(opts);
      const timer = setTimeout(() => { s.destroy(); reject(new KafkaConnectionError(`connect timeout to ${this.host}:${this.port}`)); }, this.cfg.connectTimeoutMs || 10000);
      s.once(t ? "secureConnect" : "connect", () => { clearTimeout(timer); s.removeAllListeners("error"); resolve(s); });
      s.once("error", e => { clearTimeout(timer); s.destroy(); reject(new KafkaConnectionError(`connect to ${this.host}:${this.port} failed: ${e.code || e.message}`, e.code === "ERR_TLS_CERT_ALTNAME_INVALID" || /certificate|self.signed/i.test(e.message) ? "KAFKA_TLS" : "KAFKA_CONNECTION")); });
    });
    this.socket = sock;
    sock.setNoDelay(true);
    sock.on("data", d => this._onData(d));
    sock.on("error", e => this._fail(new KafkaConnectionError(`connection to ${this.host}:${this.port}: ${e.code || e.message}`)));
    sock.on("close", () => this._fail(new KafkaConnectionError(`connection to ${this.host}:${this.port} closed`)));
    try {
      await this._negotiate();
      if (this.cfg.sasl) await this._authenticate();
    } catch (e) { this._fail(e); throw e; }
    return this;
  }

  async _negotiate() {
    const res = await this.request("ApiVersions", {}, { version: 0 });
    if (res.errorCode && res.errorCode !== ERR.UNSUPPORTED_VERSION) throw new KafkaError(res.errorCode, "ApiVersions");
    const brokerRanges = new Map((res.apis || []).map(a => [a.key, a]));
    const chosen = {}; const missing = [];
    for (const [name, api] of Object.entries(APIS)) {
      const b = brokerRanges.get(api.key);
      const v = b ? api.versions.find(x => x >= b.min && x <= b.max) : undefined;
      if (v === undefined) missing.push(`${name} v${api.versions.join("/")}` + (b ? ` (broker ${b.min}-${b.max})` : " (not offered)"));
      else chosen[name] = v;
    }
    // CreateTopics and the SASL APIs are only needed when used
    const optional = new Set(["CreateTopics", "SaslHandshake", "SaslAuthenticate"]);
    const fatal = missing.filter(m => !optional.has(m.split(" ")[0]) || (this.cfg.sasl && m.startsWith("Sasl")));
    if (fatal.length) throw new KafkaConnectionError(`broker ${this.host}:${this.port} does not support the protocol versions this client needs: ${fatal.join(", ")}`, "KAFKA_UNSUPPORTED_VERSION");
    this.versions = chosen;
  }

  async _authenticate() {
    const { mechanism, username, password } = this.cfg.sasl;
    const mech = String(mechanism || "PLAIN").toUpperCase();
    if (mech !== "PLAIN" && !MECHS[mech]) throw new KafkaConnectionError("unsupported SASL mechanism " + mech, "KAFKA_SASL");
    const hs = await this.request("SaslHandshake", { mechanism: mech });
    if (hs.errorCode) throw new KafkaConnectionError(`SASL handshake: ${errName(hs.errorCode)}; broker offers ${(hs.mechanisms || []).join(", ")}`, "KAFKA_SASL");
    const step = async bytes => {
      const r = await this.request("SaslAuthenticate", { authBytes: bytes });
      if (r.errorCode) throw new KafkaConnectionError(`SASL authentication failed: ${errName(r.errorCode)}${r.errorMessage ? " (" + String(r.errorMessage).slice(0, 200) + ")" : ""}`, "KAFKA_SASL");
      return r.authBytes || Buffer.alloc(0);
    };
    if (mech === "PLAIN") { await step(plainInitial(username, password)); return; }
    const sc = scramClient(mech, username, password, this.cfg.scramNonce);
    const serverFirst = await step(sc.first());
    let clientFinal;
    try { clientFinal = sc.final(serverFirst); } catch (e) { throw new KafkaConnectionError(e.message, "KAFKA_SASL"); }
    const serverFinal = await step(clientFinal);
    try { sc.verify(serverFinal); } catch (e) { throw new KafkaConnectionError(e.message, "KAFKA_SASL"); }
  }

  /** send one request; resolves with the decoded body. opts: { version, timeoutMs } */
  request(apiName, body, opts = {}) {
    if (!this.alive) return Promise.reject(new KafkaConnectionError(`connection to ${this.host}:${this.port} is closed`));
    const version = opts.version ?? (this.versions && this.versions[apiName]);
    if (version === undefined) return Promise.reject(new KafkaConnectionError(`broker ${this.host}:${this.port} does not support ${apiName}`, "KAFKA_UNSUPPORTED_VERSION"));
    this.corr = (this.corr + 1) & 0x7fffffff;
    const corr = this.corr;
    let frame;
    try { frame = encodeRequest(apiName, version, corr, this.cfg.clientId || "trellis", body); } catch (e) { return Promise.reject(e); }
    return new Promise((resolve, reject) => {
      const timeoutMs = opts.timeoutMs || this.cfg.requestTimeoutMs || 30000;
      const timer = setTimeout(() => {
        // a late answer would arrive out of turn: drop the connection (the caller retries on a fresh one)
        this._fail(new KafkaConnectionError(`${apiName} to ${this.host}:${this.port} timed out after ${timeoutMs} ms`, "KAFKA_TIMEOUT"));
      }, timeoutMs);
      this.pending.set(corr, { apiName, version, resolve, reject, timer });
      this.socket.write(frame);
    });
  }

  _onData(d) {
    if (this.closed) return;
    this.chunks.push(d); this.have += d.length;
    while (this.have >= 4) {
      const head = this.chunks[0].length >= 4 ? this.chunks[0] : Buffer.concat(this.chunks);
      const size = head.readInt32BE(0);
      const max = this.cfg.maxFrameBytes || 16 * 1024 * 1024;
      if (size < 4 || size > max) { this._fail(new KafkaProtocolError(`refusing ${size > max ? "oversize" : "malformed"} frame of ${size} bytes from ${this.host}:${this.port}`)); return; }
      if (this.have < 4 + size) return;
      const all = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.have);
      const frame = all.subarray(4, 4 + size);
      const rest = all.subarray(4 + size);
      this.chunks = rest.length ? [rest] : []; this.have = rest.length;
      this._onFrame(frame);
      if (this.closed) return;
    }
  }

  _onFrame(frame) {
    const corr = frame.readInt32BE(0);
    const p = this.pending.get(corr);
    if (!p) { this._fail(new KafkaProtocolError(`unexpected correlation id ${corr} from ${this.host}:${this.port}`)); return; }
    this.pending.delete(corr); clearTimeout(p.timer);
    let body;
    try { body = decodeResponse(p.apiName, p.version, frame, 4); } catch (e) {
      p.reject(e instanceof KafkaProtocolError ? e : new KafkaProtocolError(e.message));
      this._fail(new KafkaProtocolError(`malformed ${p.apiName} response from ${this.host}:${this.port}`));
      return;
    }
    p.resolve(body);
  }

  _fail(err) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.pending.clear();
    if (this.socket) this.socket.destroy();
    this.emit("closed", err);
  }

  close() { this._fail(new KafkaConnectionError(`connection to ${this.host}:${this.port} closed by client`)); }
}

module.exports = { Connection, KafkaConnectionError, isLoopback, checkTransportPolicy };
