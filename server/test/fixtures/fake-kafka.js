"use strict";
/** A fake Kafka cluster for the bus adapter tests: one or more brokers on 127.0.0.1 that speak the subset the adapter
 *  uses, at the same versions (ApiVersions v0, Metadata v5, Produce v3, Fetch v4, ListOffsets v1, InitProducerId v0,
 *  FindCoordinator v1, JoinGroup v2, SyncGroup v1, Heartbeat v1, LeaveGroup v1, OffsetCommit v2, OffsetFetch v1,
 *  CreateTopics v2, SaslHandshake v1, SaslAuthenticate v0). Requests on one connection are answered in order, one at a
 *  time, like a real broker (a long-polling Fetch holds its connection).
 *
 *  Models: partition leaders (moveLeader), a log per partition (batches with assigned offsets, CRC checked on append),
 *  idempotent-producer sequence checks (duplicates of the last five batches answer with their first offset, gaps answer
 *  OUT_OF_ORDER_SEQUENCE_NUMBER), the classic group protocol (PreparingRebalance -> CompletingRebalance -> Stable,
 *  session expiry, leave), offset commits (with a commit log for assertions), SASL PLAIN and SCRAM-SHA-256/512, TLS.
 *  Faults: cluster.faults.push({ api, node?, action: "close" | "closeAfter" | "error" | "raw", code?, frame?, times? }). */
const net = require("node:net");
const tls = require("node:tls");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const { Writer, Reader, crc32c, decodeRecordBatches } = require("../../src/bus/kafka-codec");

const K = { Produce: 0, Fetch: 1, ListOffsets: 2, Metadata: 3, OffsetCommit: 8, OffsetFetch: 9, FindCoordinator: 10, JoinGroup: 11, Heartbeat: 12, LeaveGroup: 13, SyncGroup: 14, SaslHandshake: 17, ApiVersions: 18, CreateTopics: 19, InitProducerId: 22, SaslAuthenticate: 36 };
const NAMES = Object.fromEntries(Object.entries(K).map(([k, v]) => [v, k]));
const DEFAULT_VERSIONS = { Produce: [3, 11], Fetch: [4, 16], ListOffsets: [1, 8], Metadata: [0, 12], OffsetCommit: [2, 9], OffsetFetch: [1, 9], FindCoordinator: [1, 5], JoinGroup: [2, 9], Heartbeat: [0, 4], LeaveGroup: [0, 5], SyncGroup: [0, 5], SaslHandshake: [0, 1], ApiVersions: [0, 3], CreateTopics: [2, 7], InitProducerId: [0, 5], SaslAuthenticate: [0, 2] };
const E = { NONE: 0, OFFSET_OUT_OF_RANGE: 1, CORRUPT_MESSAGE: 2, UNKNOWN_TOPIC_OR_PARTITION: 3, NOT_LEADER_OR_FOLLOWER: 6, NOT_COORDINATOR: 16, ILLEGAL_GENERATION: 22, UNKNOWN_MEMBER_ID: 25, REBALANCE_IN_PROGRESS: 27, UNSUPPORTED_SASL_MECHANISM: 33, ILLEGAL_SASL_STATE: 34, TOPIC_ALREADY_EXISTS: 36, OUT_OF_ORDER_SEQUENCE_NUMBER: 45, SASL_AUTHENTICATION_FAILED: 58, UNKNOWN_PRODUCER_ID: 59 };

/* ---------- request decoders (the client's versions) ---------- */
const DEC = {
  ApiVersions: () => ({}),
  Metadata: r => ({ topics: r.array(r => r.string()), allowAuto: r.bool() }),
  Produce: r => ({ txn: r.string(), acks: r.int16(), timeoutMs: r.int32(), topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), records: r.bytes() })) })) }),
  Fetch: r => ({ replica: r.int32(), maxWaitMs: r.int32(), minBytes: r.int32(), maxBytes: r.int32(), iso: r.int8(), topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), offset: r.int64(), maxBytes: r.int32() })) })) }),
  ListOffsets: r => ({ replica: r.int32(), topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), timestamp: r.int64() })) })) }),
  InitProducerId: r => ({ txn: r.string(), timeout: r.int32() }),
  FindCoordinator: r => ({ key: r.string(), keyType: r.int8() }),
  JoinGroup: r => ({ groupId: r.string(), sessionTimeoutMs: r.int32(), rebalanceTimeoutMs: r.int32(), memberId: r.string(), protocolType: r.string(), protocols: r.array(r => ({ name: r.string(), metadata: r.bytes() })) }),
  SyncGroup: r => ({ groupId: r.string(), generationId: r.int32(), memberId: r.string(), assignments: r.array(r => ({ memberId: r.string(), assignment: r.bytes() })) }),
  Heartbeat: r => ({ groupId: r.string(), generationId: r.int32(), memberId: r.string() }),
  LeaveGroup: r => ({ groupId: r.string(), memberId: r.string() }),
  OffsetCommit: r => ({ groupId: r.string(), generationId: r.int32(), memberId: r.string(), retention: r.int64(), topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), offset: r.int64(), metadata: r.string() })) })) }),
  OffsetFetch: r => ({ groupId: r.string(), topics: r.array(r => ({ name: r.string(), partitions: r.array(r => r.int32()) })) }),
  CreateTopics: r => ({ topics: r.array(r => ({ name: r.string(), partitions: r.int32(), rf: r.int16(), assignments: r.array(r => ({ p: r.int32(), b: r.array(r => r.int32()) })), configs: r.array(r => ({ k: r.string(), v: r.string() })) })), timeoutMs: r.int32(), validateOnly: r.bool() }),
  SaslHandshake: r => ({ mechanism: r.string() }),
  SaslAuthenticate: r => ({ authBytes: r.bytes() }),
};
const CLIENT_VERSION = { ApiVersions: 0, Metadata: 5, Produce: 3, Fetch: 4, ListOffsets: 1, InitProducerId: 0, FindCoordinator: 1, JoinGroup: 2, SyncGroup: 1, Heartbeat: 1, LeaveGroup: 1, OffsetCommit: 2, OffsetFetch: 1, CreateTopics: 2, SaslHandshake: 1, SaslAuthenticate: 0 };

function scramServer(mech, users, fixed = {}) {
  const alg = mech === "SCRAM-SHA-512" ? "sha512" : "sha256", len = alg === "sha512" ? 64 : 32;
  const H = b => crypto.createHash(alg).update(b).digest();
  const hmac = (k, d) => crypto.createHmac(alg, k).update(d).digest();
  let step = 0, user, bare, serverFirst, nonce, salted;
  return msg => {
    const s = msg.toString("utf8");
    if (step === 0) {
      step = 1;
      const m = /^n,,n=([^,]*),r=([^,]+)$/.exec(s); if (!m) throw new Error("bad client-first");
      user = m[1].replace(/=2C/g, ",").replace(/=3D/g, "="); bare = `n=${m[1]},r=${m[2]}`;
      const pw = users[user]; if (pw === undefined) throw new Error("unknown user");
      const salt = fixed.salt ? Buffer.from(fixed.salt, "base64") : crypto.randomBytes(16);
      const iter = fixed.iterations || 4096;
      nonce = m[2] + (fixed.serverNonce || crypto.randomBytes(12).toString("base64").replace(/[=+/]/g, ""));
      salted = crypto.pbkdf2Sync(pw, salt, iter, len, alg);
      serverFirst = `r=${nonce},s=${salt.toString("base64")},i=${iter}`;
      return { reply: Buffer.from(serverFirst) };
    }
    if (step === 1) {
      step = 2;
      const m = /^(c=biws,r=([^,]+)),p=([^,]+)$/.exec(s); if (!m || m[2] !== nonce) throw new Error("bad client-final");
      const auth = `${bare},${serverFirst},${m[1]}`;
      const clientKey = hmac(salted, "Client Key"), storedKey = H(clientKey);
      const sig = hmac(storedKey, auth); const proof = Buffer.from(m[3], "base64");
      if (proof.length !== sig.length) throw new Error("bad proof");
      const got = Buffer.alloc(sig.length); for (let i = 0; i < sig.length; i++) got[i] = proof[i] ^ sig[i];
      if (!crypto.timingSafeEqual(H(got), storedKey)) throw new Error("bad proof");
      const serverSig = fixed.badServerSignature ? crypto.randomBytes(len) : hmac(hmac(salted, "Server Key"), auth);
      return { reply: Buffer.from("v=" + serverSig.toString("base64")), done: true, user };
    }
    throw new Error("unexpected SCRAM message");
  };
}

class FakeKafka extends EventEmitter {
  /** opts: { brokers: 2, tls: { key, cert }, sasl: { mechanisms: ["PLAIN"], users: { name: pw }, scram: { salt, serverNonce, iterations, badServerSignature } },
   *          versions: { Api: [min, max] | null }, coordinator: nodeId, advertisedHost: "127.0.0.1", maxPartitionBytes } */
  constructor(opts = {}) {
    super();
    this.opts = opts; this.setMaxListeners(0);
    this.nodes = []; this.topics = new Map(); this.groups = new Map(); this.offsets = new Map();
    this.commitLog = []; this.requests = []; this.faults = []; this.nextPid = 1000; this.producers = new Map();
    this.sockets = new Set(); this.versions = Object.assign({}, DEFAULT_VERSIONS, opts.versions || {});
    this.coordinator = opts.coordinator || null; this.saslAuthed = [];
  }

  async start() {
    const n = this.opts.brokers || 1;
    for (let i = 0; i < n; i++) {
      const id = i + 1;
      const handler = sock => this._serve(sock, id);
      const server = this.opts.tls ? tls.createServer({ key: this.opts.tls.key, cert: this.opts.tls.cert }, handler) : net.createServer(handler);
      server.on("tlsClientError", () => {});
      await new Promise(r => server.listen(0, "127.0.0.1", r));
      this.nodes.push({ id, server, port: server.address().port, host: this.opts.advertisedHost || "127.0.0.1" });
    }
    this.sessionTimer = setInterval(() => this._expireSessions(), 50);
    return this;
  }
  get bootstrap() { return this.nodes.map(n => `127.0.0.1:${n.port}`); }
  async stop() {
    clearInterval(this.sessionTimer);
    for (const s of this.sockets) s.destroy();
    for (const g of this.groups.values()) for (const t of g.timers || []) clearTimeout(t);
    await Promise.all(this.nodes.map(n => new Promise(r => n.server.close(() => r()))));
  }
  dropConnections(nodeId) { for (const s of this.sockets) if (nodeId === undefined || s.nodeId === nodeId) s.destroy(); }

  /* ---------- topics ---------- */
  createTopic(name, partitions = 1, leaders) {
    if (this.topics.has(name)) return false;
    const ps = [];
    for (let p = 0; p < partitions; p++) ps.push({ leader: leaders ? leaders[p] : this.nodes[p % this.nodes.length].id, batches: [], next: 0, start: 0 });
    this.topics.set(name, ps); return true;
  }
  moveLeader(topic, partition, nodeId) { this.topics.get(topic)[partition].leader = nodeId; }
  /** decoded records of a partition (for assertions) */
  records(topic, partition) {
    const p = this.topics.get(topic)[partition];
    return p.batches.flatMap(b => decodeRecordBatches(b.buf)[0].records.map(r => Object.assign(r, { batch: b })));
  }
  /** append records as some other producer would (no producer id) */
  produceRaw(topic, partition, buf) { return this._append(topic, partition, buf, true); }
  committed(group, topic, partition) { const g = this.offsets.get(group); const v = g && g.get(topic + "/" + partition); return v === undefined ? -1 : v; }

  /* ---------- wire ---------- */
  _serve(sock, nodeId) {
    sock.nodeId = nodeId; this.sockets.add(sock);
    sock.on("close", () => this.sockets.delete(sock)); sock.on("error", () => {});
    const conn = { nodeId, sock, authed: !this.opts.sasl, sasl: null, queue: Promise.resolve() };
    let buf = Buffer.alloc(0);
    sock.on("data", d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 4) {
        const size = buf.readInt32BE(0);
        if (size < 8 || size > 64 * 1024 * 1024) { sock.destroy(); return; }
        if (buf.length < 4 + size) return;
        const frame = buf.subarray(4, 4 + size); buf = buf.subarray(4 + size);
        conn.queue = conn.queue.then(() => this._handle(conn, frame)).catch(e => { this.emit("error-handled", e); sock.destroy(); });
      }
    });
  }

  async _handle(conn, frame) {
    if (conn.sock.destroyed) return;
    const r = new Reader(frame);
    const apiKey = r.int16(), version = r.int16(), corr = r.int32(), clientId = r.string();
    const api = NAMES[apiKey];
    if (!api || CLIENT_VERSION[api] !== version) throw new Error(`fake broker: unsupported ${api || apiKey} v${version}`);
    const req = DEC[api](r);
    this.requests.push({ api, node: conn.nodeId, req, clientId });
    this.emit("request", { api, node: conn.nodeId, req });
    if (!conn.authed && api !== "ApiVersions" && api !== "SaslHandshake" && api !== "SaslAuthenticate") { conn.sock.destroy(); return; }
    const fault = this._fault(api, conn.nodeId);
    if (fault && fault.action === "close") { conn.sock.destroy(); return; }
    if (fault && fault.action === "raw") { conn.sock.write(typeof fault.frame === "function" ? fault.frame(corr) : fault.frame); return; }
    const w = new Writer(256);
    w.int32(0).int32(corr);
    await this[api](w, req, conn, fault);
    if (fault && fault.action === "closeAfter") { conn.sock.destroy(); return; }
    if (conn.sock.destroyed) return;
    const out = w.result(); out.writeInt32BE(out.length - 4, 0);
    conn.sock.write(out);
    if (conn.closeAfterWrite) conn.sock.end();
  }
  _fault(api, node) {
    const i = this.faults.findIndex(f => f.api === api && (f.node === undefined || f.node === node));
    if (i < 0) return null;
    const f = this.faults[i];
    f.times = (f.times || 1) - 1; if (f.times <= 0) this.faults.splice(i, 1);
    return f;
  }

  /* ---------- APIs ---------- */
  ApiVersions(w) {
    const list = Object.entries(this.versions).filter(([, v]) => v).map(([name, [min, max]]) => [K[name], min, max]);
    w.int16(0).array(list, (w, [k, min, max]) => w.int16(k).int16(min).int16(max));
  }
  SaslHandshake(w, req, conn) {
    const mechs = this.opts.sasl ? this.opts.sasl.mechanisms || ["PLAIN"] : [];
    if (!mechs.includes(req.mechanism)) { w.int16(E.UNSUPPORTED_SASL_MECHANISM).array(mechs, (w, s) => w.string(s)); conn.closeAfterWrite = true; return; }
    conn.sasl = { mechanism: req.mechanism, scram: req.mechanism.startsWith("SCRAM") ? scramServer(req.mechanism, this.opts.sasl.users, this.opts.sasl.scram) : null };
    w.int16(0).array(mechs, (w, s) => w.string(s));
  }
  SaslAuthenticate(w, req, conn) {
    const fail = msg => { w.int16(E.SASL_AUTHENTICATION_FAILED).string(msg).bytes(Buffer.alloc(0)); conn.closeAfterWrite = true; };
    if (!conn.sasl) { w.int16(E.ILLEGAL_SASL_STATE).string("handshake first").bytes(Buffer.alloc(0)); conn.closeAfterWrite = true; return; }
    if (conn.sasl.mechanism === "PLAIN") {
      const parts = req.authBytes.toString("utf8").split("\u0000");
      const [, user, pass] = parts;
      if (parts.length !== 3 || this.opts.sasl.users[user] === undefined || this.opts.sasl.users[user] !== pass) return fail("Authentication failed: Invalid username or password");
      conn.authed = true; this.saslAuthed.push({ mechanism: "PLAIN", user });
      w.int16(0).string(null).bytes(Buffer.alloc(0)); return;
    }
    let out;
    try { out = conn.sasl.scram(req.authBytes); } catch (e) { return fail("Authentication failed during authentication due to invalid credentials with SASL mechanism " + conn.sasl.mechanism); }
    if (out.done) { conn.authed = true; this.saslAuthed.push({ mechanism: conn.sasl.mechanism, user: out.user }); }
    w.int16(0).string(null).bytes(out.reply);
  }
  Metadata(w, req) {
    w.int32(0).array(this.nodes, (w, n) => w.int32(n.id).string(n.host).int32(n.port).string(null)).string("fake-cluster").int32(this.nodes[0].id);
    const names = req.topics === null ? [...this.topics.keys()] : req.topics;
    w.array(names, (w, name) => {
      const ps = this.topics.get(name);
      if (!ps) { w.int16(E.UNKNOWN_TOPIC_OR_PARTITION).string(name).bool(false).array([], () => {}); return; }
      w.int16(0).string(name).bool(false).array(ps.map((p, i) => [i, p]), (w, [i, p]) => w.int16(0).int32(i).int32(p.leader).array([p.leader], (w, x) => w.int32(x)).array([p.leader], (w, x) => w.int32(x)).array([], () => {}));
    });
  }
  _partition(topic, partition, nodeId) {
    const ps = this.topics.get(topic); if (!ps || !ps[partition]) return { err: E.UNKNOWN_TOPIC_OR_PARTITION };
    if (ps[partition].leader !== nodeId) return { err: E.NOT_LEADER_OR_FOLLOWER };
    return { p: ps[partition] };
  }
  _append(topic, partition, buf, raw = false) {
    const p = this.topics.get(topic)[partition];
    if (buf.length < 61 || buf.readInt8(16) !== 2 || crc32c(buf, 21, buf.length) !== buf.readUInt32BE(17) || buf.readInt32BE(8) !== buf.length - 12) return { err: E.CORRUPT_MESSAGE };
    const pid = Number(buf.readBigInt64BE(43)), epoch = buf.readInt16BE(51), seq = buf.readInt32BE(53), count = buf.readInt32BE(57);
    if (pid >= 0 && !raw) {
      const key = `${topic}/${partition}/${pid}`;
      let st = this.producers.get(key);
      if (!st) { if (seq !== 0) return { err: E.OUT_OF_ORDER_SEQUENCE_NUMBER }; st = { epoch, last: -1, recent: [] }; this.producers.set(key, st); }
      const dup = st.recent.find(b => b.seq === seq && b.count === count);
      if (dup) { this.emit("duplicate", { topic, partition, seq }); return { err: 0, base: dup.base }; }
      if (seq !== st.last + 1) return { err: E.OUT_OF_ORDER_SEQUENCE_NUMBER };
      st.last = seq + count - 1;
      st.recent.push({ seq, count, base: p.next }); if (st.recent.length > 5) st.recent.shift();
    }
    const copy = Buffer.from(buf); copy.writeBigInt64BE(BigInt(p.next), 0);
    const base = p.next; const lastDelta = copy.readInt32BE(23);
    p.batches.push({ base, last: base + lastDelta, buf: copy }); p.next = base + lastDelta + 1;
    this.emit("append", { topic, partition });
    return { err: 0, base };
  }
  Produce(w, req, conn, fault) {
    const out = req.topics.map(t => ({ name: t.name, parts: t.partitions.map(pp => {
      if (fault && fault.action === "error") return { partition: pp.partition, err: fault.code, base: -1 };
      const { err, p } = this._partition(t.name, pp.partition, conn.nodeId);
      if (err) return { partition: pp.partition, err, base: -1 };
      void p;
      const r = this._append(t.name, pp.partition, pp.records);
      return { partition: pp.partition, err: r.err, base: r.err ? -1 : r.base };
    }) }));
    w.array(out, (w, t) => w.string(t.name).array(t.parts, (w, p) => w.int32(p.partition).int16(p.err).int64(p.base).int64(-1))).int32(0);
  }
  async Fetch(w, req, conn, fault) {
    const collect = () => req.topics.map(t => ({ name: t.name, parts: t.partitions.map(pp => {
      if (fault && fault.action === "error") return { partition: pp.partition, err: fault.code, hw: -1, records: null };
      const { err, p } = this._partition(t.name, pp.partition, conn.nodeId);
      if (err) return { partition: pp.partition, err, hw: -1, records: null };
      if (pp.offset < p.start || pp.offset > p.next) return { partition: pp.partition, err: E.OFFSET_OUT_OF_RANGE, hw: p.next, records: null };
      const bufs = []; let size = 0;
      for (const b of p.batches) {
        if (b.last < pp.offset) continue;
        if (bufs.length && size + b.buf.length > Math.min(pp.maxBytes, this.opts.maxPartitionBytes || Infinity)) break;
        bufs.push(b.buf); size += b.buf.length;
      }
      return { partition: pp.partition, err: 0, hw: p.next, records: bufs.length ? Buffer.concat(bufs) : null };
    }) }));
    let res = collect();
    const empty = rs => rs.every(t => t.parts.every(p => !p.err && !p.records));
    if (empty(res) && req.maxWaitMs > 0) {
      await new Promise(resolve => {
        const t = setTimeout(done, req.maxWaitMs);
        const names = new Set(req.topics.map(t => t.name));
        const on = e => { if (names.has(e.topic)) done(); };
        function done() { clearTimeout(t); self.off("append", on); resolve(); }
        const self = this; this.on("append", on);
      });
      res = collect();
    }
    w.int32(0).array(res, (w, t) => w.string(t.name).array(t.parts, (w, p) => w.int32(p.partition).int16(p.err).int64(p.hw).int64(p.hw).array(null, () => {}).bytes(p.records)));
  }
  ListOffsets(w, req, conn) {
    w.array(req.topics, (w, t) => w.string(t.name).array(t.partitions, (w, pp) => {
      const { err, p } = this._partition(t.name, pp.partition, conn.nodeId);
      if (err) { w.int32(pp.partition).int16(err).int64(-1).int64(-1); return; }
      w.int32(pp.partition).int16(0).int64(-1).int64(pp.timestamp === -2 ? p.start : p.next);
    }));
  }
  InitProducerId(w) { w.int32(0).int16(0).int64(this.nextPid++).int16(0); }
  CreateTopics(w, req) {
    w.int32(0).array(req.topics, (w, t) => {
      const ok = this.createTopic(t.name, t.partitions);
      this.emit("created", t);
      w.string(t.name).int16(ok ? 0 : E.TOPIC_ALREADY_EXISTS).string(null);
    });
  }
  FindCoordinator(w, req) {
    const id = this.coordinator || this.nodes[crypto.createHash("md5").update(req.key).digest()[0] % this.nodes.length].id;
    const n = this.nodes.find(x => x.id === id);
    w.int32(0).int16(0).string(null).int32(n.id).string(n.host).int32(n.port);
  }
  _isCoordinator(conn, groupId) {
    const id = this.coordinator || this.nodes[crypto.createHash("md5").update(groupId).digest()[0] % this.nodes.length].id;
    return conn.nodeId === id;
  }

  /* ---------- classic group protocol ---------- */
  _group(id) {
    let g = this.groups.get(id);
    if (!g) { g = { id, state: "Empty", generation: 0, members: new Map(), leader: null, protocol: null, timers: [], rebalanceTimer: null }; this.groups.set(id, g); }
    return g;
  }
  _prepare(g) {
    if (g.state === "PreparingRebalance") return;
    // pending syncs of an unfinished round learn about the new rebalance
    for (const m of g.members.values()) if (m.syncWait) { const f = m.syncWait; m.syncWait = null; f({ err: E.REBALANCE_IN_PROGRESS }); }
    g.state = "PreparingRebalance";
    const rt = Math.max(...[...g.members.values()].map(m => m.rebalanceTimeoutMs), 1000);
    clearTimeout(g.rebalanceTimer);
    g.rebalanceTimer = setTimeout(() => this._completeJoin(g, true), rt);
    g.timers.push(g.rebalanceTimer);
  }
  _completeJoin(g, force = false) {
    if (g.state !== "PreparingRebalance") return;
    const members = [...g.members.values()];
    if (!force && members.some(m => !m.joinWait)) return;
    for (const m of members) if (!m.joinWait) g.members.delete(m.id); // missed the rebalance
    clearTimeout(g.rebalanceTimer);
    if (!g.members.size) { g.state = "Empty"; g.generation++; return; }
    g.generation++; g.state = "CompletingRebalance";
    if (!g.members.has(g.leader)) g.leader = [...g.members.keys()][0];
    const all = [...g.members.values()];
    for (const m of all) {
      const f = m.joinWait; m.joinWait = null; m.lastHb = Date.now();
      f({ err: 0, generation: g.generation, leader: g.leader, memberId: m.id, members: m.id === g.leader ? all.map(x => ({ id: x.id, metadata: x.metadata })) : [] });
    }
    this.emit("rebalanced", { group: g.id, generation: g.generation, members: all.map(m => m.id) });
  }
  async JoinGroup(w, req, conn) {
    const g = this._group(req.groupId);
    let res;
    if (!this._isCoordinator(conn, req.groupId)) res = { err: E.NOT_COORDINATOR };
    else if (req.memberId && !g.members.has(req.memberId)) res = { err: E.UNKNOWN_MEMBER_ID };
    else {
      const id = req.memberId || `${req.groupId}-${crypto.randomBytes(6).toString("hex")}`;
      const old = g.members.get(id) || {};
      const m = Object.assign(old, { id, metadata: req.protocols[0].metadata, protocol: req.protocols[0].name, sessionTimeoutMs: req.sessionTimeoutMs, rebalanceTimeoutMs: req.rebalanceTimeoutMs, lastHb: Date.now() });
      g.members.set(id, m);
      g.protocol = m.protocol;
      res = await new Promise(resolve => {
        m.joinWait = resolve;
        this._prepare(g);
        setImmediate(() => this._completeJoin(g));
      });
    }
    w.int32(0).int16(res.err).int32(res.err ? -1 : res.generation).string(res.err ? "" : g.protocol).string(res.err ? "" : res.leader).string(res.err ? (req.memberId || "") : res.memberId)
      .array(res.err ? [] : res.members, (w, m) => w.string(m.id).bytes(m.metadata));
  }
  async SyncGroup(w, req) {
    const g = this._group(req.groupId); const m = g.members.get(req.memberId);
    let res;
    if (!m) res = { err: E.UNKNOWN_MEMBER_ID };
    else if (req.generationId !== g.generation) res = { err: E.ILLEGAL_GENERATION };
    else if (g.state === "PreparingRebalance") res = { err: E.REBALANCE_IN_PROGRESS };
    else if (g.state === "Stable") res = { err: 0, assignment: m.assignment };
    else {
      if (req.memberId === g.leader) {
        for (const a of req.assignments) { const x = g.members.get(a.memberId); if (x) x.assignment = a.assignment; }
        g.state = "Stable";
        for (const x of g.members.values()) if (x.syncWait && x !== m) { const f = x.syncWait; x.syncWait = null; f({ err: 0, assignment: x.assignment }); }
        res = { err: 0, assignment: m.assignment };
      } else res = await new Promise(resolve => { m.syncWait = resolve; });
    }
    w.int32(0).int16(res.err).bytes(res.err ? Buffer.alloc(0) : res.assignment || Buffer.alloc(0));
  }
  Heartbeat(w, req) {
    const g = this._group(req.groupId); const m = g.members.get(req.memberId);
    let err = 0;
    if (!m) err = E.UNKNOWN_MEMBER_ID;
    else if (req.generationId !== g.generation) err = E.ILLEGAL_GENERATION;
    else { m.lastHb = Date.now(); if (g.state === "PreparingRebalance") err = E.REBALANCE_IN_PROGRESS; }
    w.int32(0).int16(err);
  }
  LeaveGroup(w, req) {
    const g = this._group(req.groupId);
    if (!g.members.has(req.memberId)) { w.int32(0).int16(E.UNKNOWN_MEMBER_ID); return; }
    g.members.delete(req.memberId);
    this.emit("left", { group: g.id, memberId: req.memberId });
    if (g.members.size) { this._prepare(g); setImmediate(() => this._completeJoin(g)); } else { g.state = "Empty"; }
    w.int32(0).int16(0);
  }
  _expireSessions() {
    const now = Date.now();
    for (const g of this.groups.values()) {
      for (const m of [...g.members.values()]) {
        if (!m.joinWait && !m.syncWait && now - m.lastHb > m.sessionTimeoutMs) {
          g.members.delete(m.id); this.emit("expired", { group: g.id, memberId: m.id });
          if (g.members.size) { this._prepare(g); setImmediate(() => this._completeJoin(g)); } else g.state = "Empty";
        }
      }
    }
  }
  OffsetCommit(w, req) {
    const g = this._group(req.groupId);
    let err = 0;
    if (req.generationId >= 0 || req.memberId) {
      if (!g.members.has(req.memberId)) err = E.UNKNOWN_MEMBER_ID;
      else if (req.generationId !== g.generation) err = E.ILLEGAL_GENERATION;
      else if (g.state === "CompletingRebalance") err = E.REBALANCE_IN_PROGRESS;
    }
    if (!this.offsets.has(req.groupId)) this.offsets.set(req.groupId, new Map());
    const store = this.offsets.get(req.groupId);
    w.array(req.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => {
      if (!err) { store.set(t.name + "/" + p.partition, p.offset); this.commitLog.push({ group: req.groupId, topic: t.name, partition: p.partition, offset: p.offset, memberId: req.memberId, at: Date.now() }); }
      w.int32(p.partition).int16(err);
    }));
    if (!err) this.emit("commit", { group: req.groupId });
  }
  OffsetFetch(w, req) {
    const store = this.offsets.get(req.groupId) || new Map();
    w.array(req.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => {
      const v = store.get(t.name + "/" + p);
      w.int32(p).int64(v === undefined ? -1 : v).string("").int16(0);
    }));
  }
}

module.exports = { FakeKafka, scramServer, K };
