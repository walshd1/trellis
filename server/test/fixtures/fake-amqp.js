"use strict";
/**
 * A small fake RabbitMQ for the AMQP adapter tests (test/bus-amqp.test.js). It speaks the AMQP 0-9-1 subset the adapter
 * uses over a local socket (127.0.0.1 only; TCP or TLS): the protocol header, connection.start / start-ok (SASL PLAIN
 * against a user table, EXTERNAL from a verified TLS client certificate) / tune / tune-ok / open, heartbeats, channels,
 * exchange.declare (topic, direct), queue.declare (server-named, exclusive, auto-delete, arguments), queue.bind,
 * basic.qos (prefetch enforced per channel), basic.consume / cancel, basic.publish with content assembly, confirm.select
 * with basic.ack (optionally batched with multiple=1) or basic.nack, basic.deliver split by the negotiated frame-max,
 * basic.ack / nack / reject with requeue or dead-lettering through x-dead-letter-exchange (adding x-death),
 * x-single-active-consumer, connection.blocked / unblocked, consumer cancel notification, and connection.close.
 *
 * It has its OWN encoder/decoder, written separately from server/src/bus/amqp-codec.js, so a symmetric bug in the
 * adapter's codec does not pass unnoticed. It also checks what the client sends (frame sizes against frame-max, frame-end
 * octets, content order) and records violations in `violations`.
 *
 * Test hooks: frames (every method received), block()/unblock(), freeze() (stop reading and writing, sockets stay open:
 * a dead peer), restart({wipe}) (drop every socket, optionally forget all topology, listen again on the same port),
 * inject(bytes) (raw bytes to every client), cancelConsumers(queue), confirmMode ("ack" | "nack" | "hold" | "batch").
 */
const net = require("node:net");
const tls = require("node:tls");
const crypto = require("node:crypto");

/* ---------------- independent wire helpers ---------------- */
function W() { const parts = []; const o = {
  oct(v) { parts.push(Buffer.from([v & 255])); return o; },
  short(v) { const b = Buffer.alloc(2); b.writeUInt16BE(v); parts.push(b); return o; },
  long(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); parts.push(b); return o; },
  ll(v) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); parts.push(b); return o; },
  sstr(s) { const b = Buffer.from(String(s)); parts.push(Buffer.from([b.length]), b); return o; },
  lstr(s) { const b = Buffer.isBuffer(s) ? s : Buffer.from(String(s)); o.long(b.length); parts.push(b); return o; },
  table(t) { const inner = W(); for (const [k, v] of Object.entries(t || {})) { inner.sstr(k); fieldValue(inner, v); } o.lstr(inner.buf()); return o; },
  raw(b) { parts.push(b); return o; },
  buf() { return Buffer.concat(parts); },
}; return o; }
/** Values: string -> S, boolean -> t, {l: n} -> l, integer -> I, array -> A, Date -> T, object -> F. */
function fieldValue(w, v) {
  if (typeof v === "string") w.raw(Buffer.from("S")).lstr(v);
  else if (typeof v === "boolean") w.raw(Buffer.from("t")).oct(v ? 1 : 0);
  else if (typeof v === "number") { const b = Buffer.alloc(4); b.writeInt32BE(v); w.raw(Buffer.from("I")).raw(b); }
  else if (v && typeof v === "object" && "l" in v && Object.keys(v).length === 1) { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(v.l)); w.raw(Buffer.from("l")).raw(b); }
  else if (Array.isArray(v)) { const inner = W(); for (const x of v) fieldValue(inner, x); w.raw(Buffer.from("A")).lstr(inner.buf()); }
  else if (v instanceof Date) w.raw(Buffer.from("T")).ll(Math.floor(v.getTime() / 1000));
  else if (v && typeof v === "object") w.raw(Buffer.from("F")).table(v);
  else w.raw(Buffer.from("V"));
}
function R(buf) { let p = 0; const o = {
  oct() { return buf[p++]; }, short() { const v = buf.readUInt16BE(p); p += 2; return v; },
  long() { const v = buf.readUInt32BE(p); p += 4; return v; }, ll() { const v = Number(buf.readBigUInt64BE(p)); p += 8; return v; },
  sstr() { const n = buf[p++]; const s = buf.toString("utf8", p, p + n); p += n; return s; },
  lstr() { const n = o.long(); const b = buf.subarray(p, p + n); p += n; return b; },
  table() { const b = o.lstr(); const r = R(b); const t = {}; while (!r.end()) { const k = r.sstr(); t[k] = r.value(); } return t; },
  value() {
    const c = String.fromCharCode(buf[p++]);
    if (c === "S") return o.lstr().toString(); if (c === "t") return o.oct() === 1;
    if (c === "I") { const v = buf.readInt32BE(p); p += 4; return v; }
    if (c === "l") { const v = Number(buf.readBigInt64BE(p)); p += 8; return v; }
    if (c === "F") return o.table(); if (c === "V") return null;
    if (c === "A") { const r = R(o.lstr()); const a = []; while (!r.end()) a.push(r.value()); return a; }
    if (c === "T") return new Date(o.ll() * 1000);
    throw new Error("fake: field type " + c);
  },
  bits() { return o.oct(); }, end() { return p >= buf.length; },
}; return o; }

const frame = (type, ch, payload) => { const h = Buffer.alloc(7); h.writeUInt8(type); h.writeUInt16BE(ch, 1); h.writeUInt32BE(payload.length, 3); return Buffer.concat([h, payload, Buffer.from([0xce])]); };
const method = (ch, cls, mth, body = Buffer.alloc(0)) => frame(1, ch, Buffer.concat([W().short(cls).short(mth).buf(), body]));

// Server -> client method bodies (argument encoding per the spec, independent of the adapter's tables).
const S = {
  start: () => W().oct(0).oct(9).table({ product: "FakeRabbit", version: "0.0.1", capabilities: { publisher_confirms: true, "basic.nack": true, consumer_cancel_notify: true, "connection.blocked": true, authentication_failure_close: true } }).lstr("PLAIN EXTERNAL").lstr("en_US").buf(),
  tune: (chMax, fMax, hb) => W().short(chMax).long(fMax).short(hb).buf(),
  close: (code, text, c = 0, m = 0) => W().short(code).sstr(text).short(c).short(m).buf(),
};

const DEFAULTS = { users: { guest: "guest" }, vhosts: ["/"], heartbeat: 0, frameMax: 131072, channelMax: 2047, tls: null, sendHeartbeats: true, confirmMode: "ack", batchSize: 3 };

async function startFakeAmqp(options = {}) {
  const o = Object.assign({}, DEFAULTS, options);
  const fake = {
    opts: o, port: 0, frames: [], violations: [], conns: new Set(), exchanges: new Map(), queues: new Map(), bindings: [],
    blocked: false, publishesWhileBlocked: 0, published: [], connections: 0, startOks: [], tuneOks: [], heartbeatsReceived: 0,
    maxUnacked: 0, server: null,
  };
  fake.exchanges.set("", { type: "direct", durable: true });

  const listen = () => new Promise(res => {
    fake.server = o.tls ? tls.createServer(Object.assign({ requestCert: !!o.tls.ca, rejectUnauthorized: !!o.tls.ca }, o.tls), sock => serve(sock)) : net.createServer(sock => serve(sock));
    fake.server.listen(fake.port, "127.0.0.1", () => { fake.port = fake.server.address().port; res(); });
  });

  function serve(sock) {
    sock.setNoDelay(true);
    fake.connections++;
    const conn = { sock, buf: Buffer.alloc(0), gotHeader: false, channels: new Map(), frameMax: 4096 + 4096, chMax: o.channelMax, hb: 0, frozen: false, caps: {}, user: null, open: false, hbTimer: null, closed: false, closingIds: new Set() };
    fake.conns.add(conn);
    sock.on("data", d => { if (!conn.frozen) onData(conn, d); });
    sock.on("error", () => {});
    sock.on("close", () => dropConn(conn));
  }

  const send = (conn, b) => { if (!conn.closed && !conn.frozen && !conn.sock.destroyed) conn.sock.write(b); };

  function onData(conn, d) {
    conn.buf = Buffer.concat([conn.buf, d]);
    if (!conn.gotHeader) {
      if (conn.buf.length < 8) return;
      const h = conn.buf.subarray(0, 8); conn.buf = conn.buf.subarray(8);
      if (!h.equals(Buffer.from([0x41, 0x4d, 0x51, 0x50, 0, 0, 9, 1]))) { conn.sock.end(Buffer.from([0x41, 0x4d, 0x51, 0x50, 0, 0, 9, 1])); return; }
      conn.gotHeader = true;
      send(conn, method(0, 10, 10, S.start()));
    }
    while (conn.buf.length >= 7) {
      const type = conn.buf[0], ch = conn.buf.readUInt16BE(1), size = conn.buf.readUInt32BE(3);
      if (size + 8 > conn.frameMax) { fake.violations.push(`client frame of ${size + 8} bytes > frame-max ${conn.frameMax}`); conn.sock.destroy(); return; }
      if (conn.buf.length < size + 8) return;
      if (conn.buf[size + 7] !== 0xce) { fake.violations.push("bad frame-end from client"); conn.sock.destroy(); return; }
      const payload = conn.buf.subarray(7, 7 + size); conn.buf = conn.buf.subarray(size + 8);
      try { onFrame(conn, type, ch, payload); } catch (e) { fake.violations.push("fake could not handle a client frame: " + e.message); conn.sock.destroy(); return; }
      if (conn.closed || conn.frozen) return;
    }
  }

  function onFrame(conn, type, chId, payload) {
    if (type === 8) { fake.heartbeatsReceived++; return; }
    if (conn.closingIds.has(chId)) { // the broker closed this channel: discard until the client's close-ok (spec)
      if (type === 1 && payload.readUInt16BE(0) === 20 && payload.readUInt16BE(2) === 41) conn.closingIds.delete(chId);
      return;
    }
    const ch = conn.channels.get(chId);
    if (type === 2 || type === 3) {
      if (!ch || !ch.content) { fake.violations.push(`content frame type ${type} without a publish on channel ${chId}`); return; }
      const c = ch.content;
      if (type === 2) {
        const r = R(payload); r.short(); r.short(); c.size = r.ll(); const flags = r.short(); c.props = readProps(r, flags);
        if (c.size === 0) finishPublish(conn, ch);
      } else {
        c.frames.push(payload.length); c.parts.push(Buffer.from(payload)); c.got += payload.length;
        if (payload.length > conn.frameMax - 8) fake.violations.push("body frame above frame-max");
        if (c.got >= c.size) finishPublish(conn, ch);
      }
      return;
    }
    const r = R(payload); const cls = r.short(), mth = r.short();
    const rec = { conn: conn.id, ch: chId, cls, mth, name: NAMES[cls * 1000 + mth] || `${cls}.${mth}`, args: {} };
    fake.frames.push(rec);
    handleMethod(conn, chId, ch, rec, r);
  }

  function readProps(r, flags) {
    const p = {}; const names = ["contentType", "contentEncoding", "headers", "deliveryMode", "priority", "correlationId", "replyTo", "expiration", "messageId", "timestamp", "type", "userId", "appId", "clusterId"];
    names.forEach((n, i) => {
      if (!(flags & (1 << (15 - i)))) return;
      if (n === "headers") p[n] = r.table(); else if (n === "deliveryMode" || n === "priority") p[n] = r.oct(); else if (n === "timestamp") p[n] = r.ll(); else p[n] = r.sstr();
    });
    return p;
  }
  function writeProps(p) {
    const names = ["contentType", "contentEncoding", "headers", "deliveryMode", "priority", "correlationId", "replyTo", "expiration", "messageId", "timestamp", "type", "userId", "appId", "clusterId"];
    let flags = 0; const w = W();
    names.forEach((n, i) => {
      if (p[n] === undefined) return; flags |= 1 << (15 - i);
      if (n === "headers") w.table(p[n]); else if (n === "deliveryMode" || n === "priority") w.oct(p[n]); else if (n === "timestamp") w.ll(p[n]); else w.sstr(p[n]);
    });
    return W().short(flags).raw(w.buf()).buf();
  }

  function chClose(conn, chId, code, text, cls, mth) {
    const ch = conn.channels.get(chId);
    if (ch) { ch.closingByServer = true; releaseChannel(conn, ch); }
    conn.closingIds.add(chId);
    send(conn, method(chId, 20, 40, S.close(code, text, cls, mth)));
  }

  function handleMethod(conn, chId, ch, rec, r) {
    const a = rec.args;
    switch (rec.name) {
      case "connection.start-ok": {
        a.clientProperties = r.table(); a.mechanism = r.sstr(); a.response = r.lstr(); a.locale = r.sstr();
        fake.startOks.push(a); conn.caps = (a.clientProperties.capabilities) || {};
        if (a.mechanism === "PLAIN") {
          const parts = a.response.toString().split("\0");
          if (parts.length !== 3 || o.users[parts[1]] === undefined || o.users[parts[1]] !== parts[2]) return refuse(conn);
          conn.user = parts[1];
        } else if (a.mechanism === "EXTERNAL") {
          const cert = conn.sock.getPeerCertificate ? conn.sock.getPeerCertificate() : null;
          if (!conn.sock.authorized || !cert || !cert.subject) return refuse(conn);
          conn.user = cert.subject.CN;
        } else return refuse(conn);
        send(conn, method(0, 10, 30, S.tune(o.channelMax, o.frameMax, o.heartbeat)));
        return;
      }
      case "connection.tune-ok": {
        a.channelMax = r.short(); a.frameMax = r.long(); a.heartbeat = r.short(); fake.tuneOks.push(a);
        conn.frameMax = a.frameMax || o.frameMax; conn.chMax = a.channelMax; conn.hb = a.heartbeat;
        if (conn.hb && o.sendHeartbeats) { conn.hbTimer = setInterval(() => send(conn, frame(8, 0, Buffer.alloc(0))), conn.hb * 500); conn.hbTimer.unref(); }
        return;
      }
      case "connection.open": {
        a.virtualHost = r.sstr();
        if (!o.vhosts.includes(a.virtualHost)) { send(conn, method(0, 10, 50, S.close(530, "NOT_ALLOWED - vhost not found", 10, 40))); return; }
        conn.open = true; send(conn, method(0, 10, 41, W().sstr("").buf())); return;
      }
      case "connection.close": a.replyCode = r.short(); a.replyText = r.sstr(); a.classId = r.short(); a.methodId = r.short(); send(conn, method(0, 10, 51)); conn.sock.end(); return;
      case "connection.close-ok": conn.sock.end(); return;
      case "channel.open": {
        if (conn.channels.has(chId)) { fake.violations.push("channel opened twice"); return; }
        if (chId > conn.chMax || chId === 0) fake.violations.push(`channel ${chId} above channel-max`);
        conn.channels.set(chId, { id: chId, prefetch: 0, unacked: new Map(), nextTag: 1, confirm: false, seq: 0, content: null, held: [] });
        send(conn, method(chId, 20, 11, W().lstr("").buf())); return;
      }
      case "channel.close": if (ch) releaseChannel(conn, ch); send(conn, method(chId, 20, 41)); return;
      case "channel.close-ok": conn.channels.delete(chId); return;
      case "channel.flow-ok": return;
    }
    if (!ch) { fake.violations.push(`${rec.name} on unopened channel ${chId}`); return; }
    if (ch.closingByServer) return;
    switch (rec.name) {
      case "exchange.declare": {
        r.short(); a.exchange = r.sstr(); a.type = r.sstr(); a.bits = r.bits(); a.arguments = r.table();
        const ex = fake.exchanges.get(a.exchange);
        if (ex && ex.type !== a.type) return chClose(conn, chId, 406, `PRECONDITION_FAILED - inequivalent arg 'type' for exchange '${a.exchange}'`, 40, 10);
        fake.exchanges.set(a.exchange, { type: a.type, durable: !!(a.bits & 2) });
        send(conn, method(chId, 40, 11)); return;
      }
      case "queue.declare": {
        r.short(); a.queue = r.sstr(); a.bits = r.bits(); a.arguments = r.table();
        const name = a.queue || "amq.gen-" + crypto.randomBytes(6).toString("base64url");
        let q = fake.queues.get(name);
        if (q && q.owner && q.owner !== conn) return chClose(conn, chId, 405, `RESOURCE_LOCKED - cannot obtain exclusive access to locked queue '${name}'`, 50, 10);
        if (!q) {
          q = { name, durable: !!(a.bits & 2), exclusive: !!(a.bits & 4), autoDelete: !!(a.bits & 8), args: a.arguments, messages: [], consumers: [], rr: 0, owner: (a.bits & 4) ? conn : null };
          fake.queues.set(name, q);
        }
        send(conn, method(chId, 50, 11, W().sstr(name).long(q.messages.length).long(q.consumers.length).buf())); return;
      }
      case "queue.bind": {
        r.short(); a.queue = r.sstr(); a.exchange = r.sstr(); a.routingKey = r.sstr(); a.bits = r.bits(); a.arguments = r.table();
        if (!fake.queues.has(a.queue)) return chClose(conn, chId, 404, `NOT_FOUND - no queue '${a.queue}'`, 50, 20);
        if (!fake.exchanges.has(a.exchange)) return chClose(conn, chId, 404, `NOT_FOUND - no exchange '${a.exchange}'`, 50, 20);
        if (!fake.bindings.some(b => b.queue === a.queue && b.exchange === a.exchange && b.routingKey === a.routingKey)) fake.bindings.push({ queue: a.queue, exchange: a.exchange, routingKey: a.routingKey });
        send(conn, method(chId, 50, 21)); return;
      }
      case "queue.delete": {
        r.short(); a.queue = r.sstr(); a.bits = r.bits();
        const q = fake.queues.get(a.queue); const n = q ? q.messages.length : 0;
        if (q) { fake.cancelConsumers(a.queue); fake.queues.delete(a.queue); fake.bindings = fake.bindings.filter(b => b.queue !== a.queue); }
        send(conn, method(chId, 50, 41, W().long(n).buf())); return;
      }
      case "exchange.delete": r.short(); a.exchange = r.sstr(); a.bits = r.bits(); fake.exchanges.delete(a.exchange); send(conn, method(chId, 40, 21)); return;
      case "basic.qos": a.prefetchSize = r.long(); a.prefetchCount = r.short(); a.global = r.bits(); ch.prefetch = a.prefetchCount; send(conn, method(chId, 60, 11)); return;
      case "basic.consume": {
        r.short(); a.queue = r.sstr(); a.consumerTag = r.sstr(); a.bits = r.bits(); a.arguments = r.table();
        const q = fake.queues.get(a.queue);
        if (!q) return chClose(conn, chId, 404, `NOT_FOUND - no queue '${a.queue}'`, 60, 20);
        const tag = a.consumerTag || "amq.ctag-" + crypto.randomBytes(6).toString("hex");
        q.consumers.push({ conn, ch, tag, queue: q });
        send(conn, method(chId, 60, 21, W().sstr(tag).buf()));
        dispatch(q); return;
      }
      case "basic.cancel": {
        a.consumerTag = r.sstr(); a.bits = r.bits();
        for (const q of fake.queues.values()) q.consumers = q.consumers.filter(c => !(c.conn === conn && c.tag === a.consumerTag));
        send(conn, method(chId, 60, 31, W().sstr(a.consumerTag).buf())); return;
      }
      case "basic.publish": {
        r.short(); a.exchange = r.sstr(); a.routingKey = r.sstr(); a.bits = r.bits();
        if (ch.content) fake.violations.push("publish while a previous content was incomplete");
        if (fake.blocked) fake.publishesWhileBlocked++;
        ch.content = { exchange: a.exchange, routingKey: a.routingKey, size: -1, got: 0, parts: [], frames: [], props: null };
        return;
      }
      case "basic.ack": {
        a.deliveryTag = r.ll(); a.bits = r.bits();
        settle(conn, ch, a.deliveryTag, !!(a.bits & 1), m => void m); return;
      }
      case "basic.nack": case "basic.reject": {
        a.deliveryTag = r.ll(); a.bits = r.bits();
        const multiple = rec.name === "basic.nack" && !!(a.bits & 1);
        const requeue = rec.name === "basic.nack" ? !!(a.bits & 2) : !!(a.bits & 1);
        settle(conn, ch, a.deliveryTag, multiple, (m, q) => { if (requeue) { m.redelivered = true; q.messages.unshift(m); } else deadLetter(q, m); });
        return;
      }
      case "confirm.select": a.bits = r.bits(); ch.confirm = true; send(conn, method(chId, 85, 11)); return;
      default: fake.violations.push("unhandled method " + rec.name);
    }
  }

  function refuse(conn) { send(conn, method(0, 10, 50, S.close(403, "ACCESS_REFUSED - Login was refused using authentication mechanism PLAIN", 0, 0))); setTimeout(() => conn.sock.end(), 20); }

  function settle(conn, ch, tag, multiple, fn) {
    const tags = multiple ? [...ch.unacked.keys()].filter(t => t <= tag || tag === 0) : [tag];
    const touched = new Set();
    for (const t of tags) {
      const u = ch.unacked.get(t);
      if (!u) { fake.violations.push(`ack/nack of unknown delivery tag ${t}`); continue; }
      ch.unacked.delete(t); fn(u.msg, u.queue); touched.add(u.queue);
    }
    for (const q of fake.queues.values()) dispatch(q);
  }

  function finishPublish(conn, ch) {
    const c = ch.content; ch.content = null;
    const msg = { exchange: c.exchange, routingKey: c.routingKey, props: c.props, body: Buffer.concat(c.parts), redelivered: false, frames: c.frames };
    fake.published.push(msg);
    if (c.got !== c.size) fake.violations.push(`body size ${c.got} != header size ${c.size}`);
    route(c.exchange, c.routingKey, msg);
    if (ch.confirm) {
      const seq = ++ch.seq;
      const mode = fake.confirmMode || o.confirmMode;
      if (mode === "ack") send(conn, method(ch.id, 60, 80, W().ll(seq).oct(0).buf()));
      else if (mode === "nack") send(conn, method(ch.id, 60, 120, W().ll(seq).oct(0).buf()));
      else if (mode === "batch") { if (seq % o.batchSize === 0) send(conn, method(ch.id, 60, 80, W().ll(seq).oct(1).buf())); }
      else ch.held.push(seq); // "hold": never confirmed
    }
  }

  function route(exchange, rk, msg) {
    const ex = fake.exchanges.get(exchange);
    if (!ex) return;
    const targets = exchange === "" ? (fake.queues.has(rk) ? [rk] : []) : fake.bindings.filter(b => b.exchange === exchange && b.routingKey === rk).map(b => b.queue);
    for (const qn of new Set(targets)) { const q = fake.queues.get(qn); if (!q) continue; q.messages.push(Object.assign({}, msg, { props: Object.assign({}, msg.props, { headers: Object.assign({}, msg.props.headers) }) })); dispatch(q); }
  }

  function deadLetter(q, m) {
    const dlx = q.args["x-dead-letter-exchange"];
    if (dlx === undefined) return;
    const rk = q.args["x-dead-letter-routing-key"] || m.routingKey;
    const h = Object.assign({}, m.props.headers);
    const deaths = Array.isArray(h["x-death"]) ? h["x-death"].map(x => Object.assign({}, x)) : [];
    const e = deaths.find(x => x.queue === q.name && x.reason === "rejected");
    if (e) e.count = { l: (typeof e.count === "object" ? e.count.l : e.count) + 1 };
    else deaths.unshift({ count: { l: 1 }, reason: "rejected", queue: q.name, time: new Date(), exchange: m.exchange, "routing-keys": [m.routingKey] });
    h["x-death"] = deaths.map(x => Object.assign({}, x, { count: typeof x.count === "object" ? x.count : { l: x.count } }));
    route(dlx, rk, Object.assign({}, m, { exchange: dlx, routingKey: rk, redelivered: false, props: Object.assign({}, m.props, { headers: h }) }));
  }

  function dispatch(q) {
    for (;;) {
      if (!q.messages.length || !q.consumers.length) return;
      const sac = q.args["x-single-active-consumer"] === true;
      const cands = sac ? [q.consumers[0]] : q.consumers;
      let chosen = null;
      for (let i = 0; i < cands.length; i++) {
        const c = cands[(q.rr + i) % cands.length];
        if (c.conn.closed || c.conn.frozen) continue;
        if (c.ch.prefetch && c.ch.unacked.size >= c.ch.prefetch) continue;
        chosen = c; q.rr = (q.rr + i + 1) % cands.length; break;
      }
      if (!chosen) return;
      const m = q.messages.shift();
      deliver(chosen, q, m);
    }
  }

  function deliver(c, q, m) {
    const { conn, ch } = c;
    const tag = ch.nextTag++;
    ch.unacked.set(tag, { msg: m, queue: q });
    fake.maxUnacked = Math.max(fake.maxUnacked, ch.unacked.size);
    const parts = [method(ch.id, 60, 60, W().sstr(c.tag).ll(tag).oct(m.redelivered ? 1 : 0).sstr(m.exchange).sstr(m.routingKey).buf()),
      frame(2, ch.id, Buffer.concat([W().short(60).short(0).ll(m.body.length).buf(), writeProps(m.props || {})]))];
    const max = conn.frameMax - 8;
    for (let off = 0; off < m.body.length; off += max) parts.push(frame(3, ch.id, m.body.subarray(off, off + max)));
    send(conn, Buffer.concat(parts));
  }

  function releaseChannel(conn, ch) {
    for (const q of fake.queues.values()) q.consumers = q.consumers.filter(c => c.ch !== ch);
    const back = new Map();
    for (const u of ch.unacked.values()) { u.msg.redelivered = true; (back.get(u.queue) || back.set(u.queue, []).get(u.queue)).push(u.msg); }
    ch.unacked.clear();
    for (const [q, ms] of back) q.messages.unshift(...ms);
    conn.channels.delete(ch.id);
    for (const q of fake.queues.values()) dispatch(q);
  }

  function dropConn(conn) {
    if (conn.closed) return;
    conn.closed = true; clearInterval(conn.hbTimer); fake.conns.delete(conn);
    for (const ch of [...conn.channels.values()]) releaseChannel(conn, ch);
    for (const [n, q] of fake.queues) if (q.owner === conn || (q.autoDelete && !q.consumers.length && q.exclusive)) { fake.queues.delete(n); fake.bindings = fake.bindings.filter(b => b.queue !== n); }
    for (const q of fake.queues.values()) dispatch(q);
  }

  fake.url = (user = "guest", pass = "guest", extra = "") => `${o.tls ? "amqps" : "amqp"}://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@127.0.0.1:${fake.port}/${extra}`;
  fake.methods = name => fake.frames.filter(f => f.name === name);
  fake.block = (reason = "low on memory") => { fake.blocked = true; for (const c of fake.conns) if (c.caps["connection.blocked"]) send(c, method(0, 10, 60, W().sstr(reason).buf())); };
  fake.unblock = () => { fake.blocked = false; for (const c of fake.conns) if (c.caps["connection.blocked"]) send(c, method(0, 10, 61)); };
  fake.freeze = () => { for (const c of fake.conns) { c.frozen = true; clearInterval(c.hbTimer); } };
  fake.inject = bytes => { for (const c of fake.conns) if (c.open) c.sock.write(bytes); };
  fake.cancelConsumers = qn => {
    const q = fake.queues.get(qn); if (!q) return 0;
    const cs = q.consumers; q.consumers = [];
    for (const c of cs) send(c.conn, method(c.ch.id, 60, 30, W().sstr(c.tag).oct(1).buf()));
    return cs.length;
  };
  fake.deleteQueue = qn => { const n = fake.cancelConsumers(qn); fake.queues.delete(qn); fake.bindings = fake.bindings.filter(b => b.queue !== qn); return n; };
  fake.closeChannelsOf = (code, text) => { for (const c of fake.conns) for (const ch of [...c.channels.values()]) chClose(c, ch.id, code, text, 0, 0); };
  fake.closeConnections = (code = 320, text = "CONNECTION_FORCED - broker forced connection closure with reason 'shutdown'") => {
    for (const c of fake.conns) { send(c, method(0, 10, 50, S.close(code, text))); setTimeout(() => c.sock.destroy(), 30); }
  };
  fake.consumerCount = qn => { const q = fake.queues.get(qn); return q ? q.consumers.length : 0; };
  fake.restart = async ({ wipe = false } = {}) => {
    for (const c of [...fake.conns]) { c.sock.destroy(); dropConn(c); }
    await new Promise(res => fake.server.close(() => res()));
    if (wipe) { fake.exchanges = new Map([["", { type: "direct", durable: true }]]); fake.queues = new Map(); fake.bindings = []; }
    else for (const [n, q] of fake.queues) if (!q.durable) { fake.queues.delete(n); fake.bindings = fake.bindings.filter(b => b.queue !== n); }
    fake.blocked = false;
    await listen();
  };
  fake.close = async () => {
    for (const c of [...fake.conns]) { c.sock.destroy(); dropConn(c); }
    await new Promise(res => fake.server.close(() => res()));
  };
  await listen();
  return fake;
}

const NAMES = {};
[[10, 11, "connection.start-ok"], [10, 21, "connection.secure-ok"], [10, 31, "connection.tune-ok"], [10, 40, "connection.open"], [10, 50, "connection.close"], [10, 51, "connection.close-ok"],
  [20, 10, "channel.open"], [20, 21, "channel.flow-ok"], [20, 40, "channel.close"], [20, 41, "channel.close-ok"], [40, 10, "exchange.declare"],
  [50, 10, "queue.declare"], [50, 20, "queue.bind"], [50, 40, "queue.delete"], [40, 20, "exchange.delete"], [60, 10, "basic.qos"], [60, 20, "basic.consume"], [60, 30, "basic.cancel"], [60, 31, "basic.cancel-ok"],
  [60, 40, "basic.publish"], [60, 80, "basic.ack"], [60, 90, "basic.reject"], [60, 120, "basic.nack"], [85, 10, "confirm.select"]].forEach(([c, m, n]) => { NAMES[c * 1000 + m] = n; });

module.exports = { startFakeAmqp, fakeFrame: frame, fakeMethod: method, W };
