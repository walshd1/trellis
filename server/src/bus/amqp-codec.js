"use strict";
/**
 * AMQP 0-9-1 wire codec for the RabbitMQ bus adapter (bus/amqp.js): field tables (with RabbitMQ's field-type letters),
 * the methods the adapter uses, basic content headers, and an incremental frame reader that validates everything a broker
 * sends (frame type, size against the negotiated frame-max, frame-end octet, truncated or malformed arguments). Written
 * from the public AMQP 0-9-1 specification (amqp0-9-1.xml / the protocol PDF) and RabbitMQ's errata page; no code from
 * client libraries. A broker is an outside party: every decode error is an AmqpError with a spec reply code (501 frame
 * error, 502 syntax error, 505 unexpected frame) and the connection layer closes the connection on it.
 */

const PROTOCOL_HEADER = Buffer.from([0x41, 0x4d, 0x51, 0x50, 0, 0, 9, 1]); // "AMQP" 0 0 9 1
const FRAME_METHOD = 1, FRAME_HEADER = 2, FRAME_BODY = 3, FRAME_HEARTBEAT = 8;
const FRAME_END = 0xce;
const FRAME_OVERHEAD = 8; // type(1) channel(2) size(4) ... frame-end(1)
const FRAME_MIN_SIZE = 4096; // spec: frame-min-size, also the largest frame allowed before connection.tune
const MAX_TABLE_DEPTH = 16;

const REPLY = {
  200: "REPLY_SUCCESS", 311: "CONTENT_TOO_LARGE", 312: "NO_ROUTE", 313: "NO_CONSUMERS", 320: "CONNECTION_FORCED",
  402: "INVALID_PATH", 403: "ACCESS_REFUSED", 404: "NOT_FOUND", 405: "RESOURCE_LOCKED", 406: "PRECONDITION_FAILED",
  501: "FRAME_ERROR", 502: "SYNTAX_ERROR", 503: "COMMAND_INVALID", 504: "CHANNEL_ERROR", 505: "UNEXPECTED_FRAME",
  506: "RESOURCE_ERROR", 530: "NOT_ALLOWED", 540: "NOT_IMPLEMENTED", 541: "INTERNAL_ERROR",
};

/** An AMQP-level error: code is the spec reply code; classId/methodId name the method that failed when known. */
class AmqpError extends Error {
  constructor(code, text, classId = 0, methodId = 0) {
    super(`${REPLY[code] || "AMQP_" + code} (${code}): ${text}`);
    this.name = "AmqpError"; this.code = code; this.replyText = String(text); this.classId = classId; this.methodId = methodId;
  }
}

/* ---------------- method table (class id, method id, argument types) ---------------- */
// Argument types: octet, short, long, longlong, shortstr, longstr, table, bit. Consecutive bits share octets (LSB first).
const METHODS = {
  "connection.start": [10, 10, "versionMajor:octet versionMinor:octet serverProperties:table mechanisms:longstr locales:longstr"],
  "connection.start-ok": [10, 11, "clientProperties:table mechanism:shortstr response:longstr locale:shortstr"],
  "connection.secure": [10, 20, "challenge:longstr"],
  "connection.secure-ok": [10, 21, "response:longstr"],
  "connection.tune": [10, 30, "channelMax:short frameMax:long heartbeat:short"],
  "connection.tune-ok": [10, 31, "channelMax:short frameMax:long heartbeat:short"],
  "connection.open": [10, 40, "virtualHost:shortstr reserved1:shortstr reserved2:bit"],
  "connection.open-ok": [10, 41, "reserved1:shortstr"],
  "connection.close": [10, 50, "replyCode:short replyText:shortstr classId:short methodId:short"],
  "connection.close-ok": [10, 51, ""],
  "connection.blocked": [10, 60, "reason:shortstr"],
  "connection.unblocked": [10, 61, ""],
  "channel.open": [20, 10, "reserved1:shortstr"],
  "channel.open-ok": [20, 11, "reserved1:longstr"],
  "channel.flow": [20, 20, "active:bit"],
  "channel.flow-ok": [20, 21, "active:bit"],
  "channel.close": [20, 40, "replyCode:short replyText:shortstr classId:short methodId:short"],
  "channel.close-ok": [20, 41, ""],
  "exchange.declare": [40, 10, "reserved1:short exchange:shortstr type:shortstr passive:bit durable:bit autoDelete:bit internal:bit noWait:bit arguments:table"],
  "exchange.declare-ok": [40, 11, ""],
  "exchange.delete": [40, 20, "reserved1:short exchange:shortstr ifUnused:bit noWait:bit"],
  "exchange.delete-ok": [40, 21, ""],
  "queue.declare": [50, 10, "reserved1:short queue:shortstr passive:bit durable:bit exclusive:bit autoDelete:bit noWait:bit arguments:table"],
  "queue.declare-ok": [50, 11, "queue:shortstr messageCount:long consumerCount:long"],
  "queue.bind": [50, 20, "reserved1:short queue:shortstr exchange:shortstr routingKey:shortstr noWait:bit arguments:table"],
  "queue.bind-ok": [50, 21, ""],
  "queue.delete": [50, 40, "reserved1:short queue:shortstr ifUnused:bit ifEmpty:bit noWait:bit"],
  "queue.delete-ok": [50, 41, "messageCount:long"],
  "basic.qos": [60, 10, "prefetchSize:long prefetchCount:short global:bit"],
  "basic.qos-ok": [60, 11, ""],
  "basic.consume": [60, 20, "reserved1:short queue:shortstr consumerTag:shortstr noLocal:bit noAck:bit exclusive:bit noWait:bit arguments:table"],
  "basic.consume-ok": [60, 21, "consumerTag:shortstr"],
  "basic.cancel": [60, 30, "consumerTag:shortstr noWait:bit"],
  "basic.cancel-ok": [60, 31, "consumerTag:shortstr"],
  "basic.publish": [60, 40, "reserved1:short exchange:shortstr routingKey:shortstr mandatory:bit immediate:bit"],
  "basic.return": [60, 50, "replyCode:short replyText:shortstr exchange:shortstr routingKey:shortstr"],
  "basic.deliver": [60, 60, "consumerTag:shortstr deliveryTag:longlong redelivered:bit exchange:shortstr routingKey:shortstr"],
  "basic.ack": [60, 80, "deliveryTag:longlong multiple:bit"],
  "basic.reject": [60, 90, "deliveryTag:longlong requeue:bit"],
  "basic.nack": [60, 120, "deliveryTag:longlong multiple:bit requeue:bit"],
  "confirm.select": [85, 10, "noWait:bit"],
  "confirm.select-ok": [85, 11, ""],
};
const BY_ID = new Map();
for (const [name, [cls, mth, spec]] of Object.entries(METHODS)) {
  const fields = spec ? spec.split(" ").map(f => { const [n, t] = f.split(":"); return { n, t }; }) : [];
  METHODS[name] = { name, classId: cls, methodId: mth, fields };
  BY_ID.set(cls * 65536 + mth, METHODS[name]);
}
/** Methods followed by a content header and body frames. */
const CONTENT_METHODS = new Set(["basic.publish", "basic.return", "basic.deliver"]);

/* ---------------- encoder ---------------- */
class Enc {
  constructor(size = 256) { this.b = Buffer.allocUnsafe(size); this.n = 0; }
  need(k) {
    if (this.n + k <= this.b.length) return;
    const nb = Buffer.allocUnsafe(Math.max(this.b.length * 2, this.n + k)); this.b.copy(nb, 0, 0, this.n); this.b = nb;
  }
  u8(v) { this.need(1); this.b.writeUInt8(v, this.n); this.n += 1; }
  u16(v) { this.need(2); this.b.writeUInt16BE(v, this.n); this.n += 2; }
  u32(v) { this.need(4); this.b.writeUInt32BE(v, this.n); this.n += 4; }
  i8(v) { this.need(1); this.b.writeInt8(v, this.n); this.n += 1; }
  i16(v) { this.need(2); this.b.writeInt16BE(v, this.n); this.n += 2; }
  i32(v) { this.need(4); this.b.writeInt32BE(v, this.n); this.n += 4; }
  u64(v) { this.need(8); this.b.writeBigUInt64BE(BigInt(v), this.n); this.n += 8; }
  i64(v) { this.need(8); this.b.writeBigInt64BE(BigInt(v), this.n); this.n += 8; }
  f64(v) { this.need(8); this.b.writeDoubleBE(v, this.n); this.n += 8; }
  raw(buf) { this.need(buf.length); buf.copy(this.b, this.n); this.n += buf.length; }
  shortstr(s) {
    const buf = Buffer.from(String(s ?? ""), "utf8");
    if (buf.length > 255) throw new RangeError("AMQP short string longer than 255 bytes");
    this.u8(buf.length); this.raw(buf);
  }
  longstr(s) { const buf = Buffer.isBuffer(s) ? s : Buffer.from(String(s ?? ""), "utf8"); this.u32(buf.length); this.raw(buf); }
  table(obj) {
    const at = this.n; this.u32(0);
    for (const [k, v] of Object.entries(obj || {})) { if (v === undefined) continue; this.shortstr(k); this.value(v); }
    this.b.writeUInt32BE(this.n - at - 4, at);
  }
  array(arr) { const at = this.n; this.u32(0); for (const v of arr) this.value(v); this.b.writeUInt32BE(this.n - at - 4, at); }
  /** One field value with its type letter (RabbitMQ's table: S t I l d x A F T V). */
  value(v) {
    if (typeof v === "string") { this.u8(0x53); this.longstr(v); } // S
    else if (typeof v === "boolean") { this.u8(0x74); this.u8(v ? 1 : 0); } // t
    else if (typeof v === "number") {
      if (Number.isInteger(v) && v >= -2147483648 && v <= 2147483647) { this.u8(0x49); this.i32(v); } // I
      else if (Number.isSafeInteger(v)) { this.u8(0x6c); this.i64(v); } // l
      else { this.u8(0x64); this.f64(v); } // d
    } else if (typeof v === "bigint") { this.u8(0x6c); this.i64(v); }
    else if (v === null) this.u8(0x56); // V
    else if (Buffer.isBuffer(v)) { this.u8(0x78); this.longstr(v); } // x
    else if (Array.isArray(v)) { this.u8(0x41); this.array(v); } // A
    else if (v instanceof Date) { this.u8(0x54); this.u64(Math.floor(v.getTime() / 1000)); } // T
    else if (typeof v === "object") { this.u8(0x46); this.table(v); } // F
    else throw new TypeError("unsupported AMQP field value: " + typeof v);
  }
  done() { return this.b.subarray(0, this.n); }
}

/* ---------------- decoder (bounds-checked; every failure is a 502 syntax error) ---------------- */
class Dec {
  constructor(buf, what = "frame") { this.b = buf; this.p = 0; this.what = what; }
  need(k) { if (this.p + k > this.b.length) throw new AmqpError(502, `truncated ${this.what}`); }
  u8() { this.need(1); return this.b[this.p++]; }
  u16() { this.need(2); const v = this.b.readUInt16BE(this.p); this.p += 2; return v; }
  u32() { this.need(4); const v = this.b.readUInt32BE(this.p); this.p += 4; return v; }
  i8() { this.need(1); const v = this.b.readInt8(this.p); this.p += 1; return v; }
  i16() { this.need(2); const v = this.b.readInt16BE(this.p); this.p += 2; return v; }
  i32() { this.need(4); const v = this.b.readInt32BE(this.p); this.p += 4; return v; }
  u64() {
    this.need(8); const v = this.b.readBigUInt64BE(this.p); this.p += 8;
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new AmqpError(502, `64-bit value out of range in ${this.what}`);
    return Number(v);
  }
  i64() { this.need(8); const v = this.b.readBigInt64BE(this.p); this.p += 8; return (v <= BigInt(Number.MAX_SAFE_INTEGER) && v >= BigInt(Number.MIN_SAFE_INTEGER)) ? Number(v) : v; }
  bytes(n) { this.need(n); const v = this.b.subarray(this.p, this.p + n); this.p += n; return v; }
  shortstr() { const n = this.u8(); return this.bytes(n).toString("utf8"); }
  longstr() { const n = this.u32(); return Buffer.from(this.bytes(n)); }
  table(depth = 0) {
    if (depth > MAX_TABLE_DEPTH) throw new AmqpError(502, `field table nested too deeply in ${this.what}`);
    const n = this.u32(); const sub = new Dec(this.bytes(n), this.what); const out = Object.create(null);
    while (sub.p < sub.b.length) { const k = sub.shortstr(); out[k] = sub.value(depth + 1); }
    return out;
  }
  array(depth) {
    if (depth > MAX_TABLE_DEPTH) throw new AmqpError(502, `field array nested too deeply in ${this.what}`);
    const n = this.u32(); const sub = new Dec(this.bytes(n), this.what); const out = [];
    while (sub.p < sub.b.length) out.push(sub.value(depth + 1));
    return out;
  }
  value(depth) {
    const t = this.u8();
    switch (t) {
      case 0x74: return this.u8() !== 0; // t boolean
      case 0x62: return this.i8(); // b int8
      case 0x42: return this.u8(); // B uint8
      case 0x73: return this.i16(); // s int16 (RabbitMQ)
      case 0x75: return this.u16(); // u uint16
      case 0x49: return this.i32(); // I int32
      case 0x69: return this.u32(); // i uint32
      case 0x6c: return this.i64(); // l int64
      case 0x66: { this.need(4); const v = this.b.readFloatBE(this.p); this.p += 4; return v; } // f
      case 0x64: { this.need(8); const v = this.b.readDoubleBE(this.p); this.p += 8; return v; } // d
      case 0x44: { const scale = this.u8(); const v = this.i32(); return v / Math.pow(10, scale); } // D decimal
      case 0x53: return this.longstr().toString("utf8"); // S long string
      case 0x78: return this.longstr(); // x byte array
      case 0x41: return this.array(depth); // A
      case 0x54: return new Date(this.u64() * 1000); // T timestamp (seconds)
      case 0x46: return this.table(depth); // F
      case 0x56: return null; // V void
      default: throw new AmqpError(502, `unknown field type 0x${t.toString(16)} in ${this.what}`);
    }
  }
}

/* ---------------- methods ---------------- */
function encodeArgs(e, def, args) {
  let bits = [];
  const flush = () => {
    for (let i = 0; i < bits.length; i += 8) { let o = 0; bits.slice(i, i + 8).forEach((b, j) => { if (b) o |= 1 << j; }); e.u8(o); }
    bits = [];
  };
  for (const f of def.fields) {
    const v = args[f.n];
    if (f.t === "bit") { bits.push(!!v); continue; }
    flush();
    switch (f.t) {
      case "octet": e.u8(v || 0); break;
      case "short": e.u16(v || 0); break;
      case "long": e.u32(v || 0); break;
      case "longlong": e.u64(v || 0); break;
      case "shortstr": e.shortstr(v ?? ""); break;
      case "longstr": e.longstr(v ?? ""); break;
      case "table": e.table(v || {}); break;
      default: throw new Error("bad field type " + f.t);
    }
  }
  flush();
}

/** One method frame: name from METHODS, args by field name. */
function methodFrame(channel, name, args = {}) {
  const def = METHODS[name]; if (!def) throw new Error("unknown AMQP method " + name);
  const e = new Enc(64);
  e.u8(FRAME_METHOD); e.u16(channel); e.u32(0); e.u16(def.classId); e.u16(def.methodId);
  encodeArgs(e, def, args);
  e.u8(FRAME_END);
  const out = e.done(); out.writeUInt32BE(out.length - FRAME_OVERHEAD, 3);
  return out;
}

/** Decode a method frame's payload into {name, classId, methodId, args}. Unknown methods are 540. */
function decodeMethod(payload) {
  const d = new Dec(payload, "method frame");
  const cls = d.u16(), mth = d.u16();
  const def = BY_ID.get(cls * 65536 + mth);
  if (!def) throw new AmqpError(540, `unknown method ${cls}.${mth}`, cls, mth);
  d.what = def.name;
  const args = {};
  let bitOctet = 0, bitPos = 8;
  for (const f of def.fields) {
    if (f.t === "bit") { if (bitPos > 7) { bitOctet = d.u8(); bitPos = 0; } args[f.n] = ((bitOctet >> bitPos++) & 1) === 1; continue; }
    bitPos = 8;
    switch (f.t) {
      case "octet": args[f.n] = d.u8(); break;
      case "short": args[f.n] = d.u16(); break;
      case "long": args[f.n] = d.u32(); break;
      case "longlong": args[f.n] = d.u64(); break;
      case "shortstr": args[f.n] = d.shortstr(); break;
      case "longstr": args[f.n] = d.longstr(); break;
      case "table": args[f.n] = d.table(); break;
    }
  }
  return { name: def.name, classId: cls, methodId: mth, args };
}

/* ---------------- basic content header ---------------- */
// Property flags, high bit first, in property-list order (spec class basic).
const PROPS = [
  ["contentType", "shortstr"], ["contentEncoding", "shortstr"], ["headers", "table"], ["deliveryMode", "octet"],
  ["priority", "octet"], ["correlationId", "shortstr"], ["replyTo", "shortstr"], ["expiration", "shortstr"],
  ["messageId", "shortstr"], ["timestamp", "longlong"], ["type", "shortstr"], ["userId", "shortstr"],
  ["appId", "shortstr"], ["clusterId", "shortstr"],
];

function headerFrame(channel, bodySize, props = {}) {
  const e = new Enc(128);
  e.u8(FRAME_HEADER); e.u16(channel); e.u32(0);
  e.u16(60); e.u16(0); e.u64(bodySize);
  let flags = 0; PROPS.forEach(([n], i) => { if (props[n] !== undefined && props[n] !== null) flags |= 1 << (15 - i); });
  e.u16(flags);
  PROPS.forEach(([n, t]) => {
    const v = props[n]; if (v === undefined || v === null) return;
    if (t === "shortstr") e.shortstr(v); else if (t === "table") e.table(v); else if (t === "octet") e.u8(v); else e.u64(v);
  });
  e.u8(FRAME_END);
  const out = e.done(); out.writeUInt32BE(out.length - FRAME_OVERHEAD, 3);
  return out;
}

function decodeHeader(payload) {
  const d = new Dec(payload, "content header");
  const classId = d.u16(); d.u16(); // weight (unused)
  const bodySize = d.u64();
  const flagWords = []; let w;
  do { w = d.u16(); flagWords.push(w); if (flagWords.length > 4) throw new AmqpError(502, "too many property flag words"); } while (w & 1);
  const flags = flagWords[0];
  const props = {};
  PROPS.forEach(([n, t], i) => {
    if (!(flags & (1 << (15 - i)))) return;
    if (t === "shortstr") props[n] = d.shortstr(); else if (t === "table") props[n] = d.table(); else if (t === "octet") props[n] = d.u8(); else props[n] = d.u64();
  });
  return { classId, bodySize, props };
}

/** Body frames for one message, each payload at most frameMax - 8 bytes (spec 4.2.6.2). */
function bodyFrames(channel, body, frameMax) {
  const max = frameMax - FRAME_OVERHEAD; const out = [];
  for (let off = 0; off < body.length; off += max) {
    const part = body.subarray(off, Math.min(body.length, off + max));
    const h = Buffer.allocUnsafe(7); h.writeUInt8(FRAME_BODY, 0); h.writeUInt16BE(channel, 1); h.writeUInt32BE(part.length, 3);
    out.push(h, part, Buffer.from([FRAME_END]));
  }
  return out;
}

const HEARTBEAT_FRAME = Buffer.from([FRAME_HEARTBEAT, 0, 0, 0, 0, 0, 0, FRAME_END]);

/**
 * Incremental frame reader. push(chunk) returns the complete frames ({type, channel, payload}); it throws an AmqpError
 * on a bad frame type, a frame larger than maxFrame (checked from the size field, before buffering the payload), a bad
 * frame-end octet, or a heartbeat on a channel other than 0. Buffered bytes never exceed one frame plus one chunk.
 */
class FrameReader {
  constructor(maxFrame = FRAME_MIN_SIZE) { this.maxFrame = maxFrame; this.chunks = []; this.len = 0; this.sawHeader = false; }
  push(chunk) {
    this.chunks.push(chunk); this.len += chunk.length;
    const frames = [];
    for (;;) {
      if (this.len < 7) break;
      const head = this.peek(7);
      if (!this.sawHeader && head[0] === 0x41 && head[1] === 0x4d) { // "AM": the broker answered with its protocol header
        const h = this.peek(Math.min(8, this.len));
        throw new AmqpError(540, `broker refused protocol AMQP 0-9-1 (it offers ${Array.from(h.subarray(4)).join(".")})`);
      }
      const type = head[0], channel = head.readUInt16BE(1), size = head.readUInt32BE(3);
      if (type !== FRAME_METHOD && type !== FRAME_HEADER && type !== FRAME_BODY && type !== FRAME_HEARTBEAT) throw new AmqpError(501, `unknown frame type ${type}`);
      if (size + FRAME_OVERHEAD > this.maxFrame) throw new AmqpError(501, `frame of ${size + FRAME_OVERHEAD} bytes exceeds frame-max ${this.maxFrame}`);
      if (type === FRAME_HEARTBEAT && channel !== 0) throw new AmqpError(501, "heartbeat frame on a non-zero channel");
      if (this.len < size + FRAME_OVERHEAD) break;
      const all = this.take(size + FRAME_OVERHEAD);
      if (all[size + 7] !== FRAME_END) throw new AmqpError(501, "bad frame-end octet");
      this.sawHeader = true;
      frames.push({ type, channel, payload: all.subarray(7, 7 + size) });
    }
    return frames;
  }
  peek(n) {
    if (this.chunks[0].length >= n) return this.chunks[0].subarray(0, n);
    const b = Buffer.concat(this.chunks); this.chunks = [b]; return b.subarray(0, n);
  }
  take(n) {
    const b = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks);
    const out = Buffer.from(b.subarray(0, n)); const rest = b.subarray(n);
    this.chunks = rest.length ? [rest] : []; this.len = rest.length;
    return out;
  }
}

module.exports = {
  PROTOCOL_HEADER, FRAME_METHOD, FRAME_HEADER, FRAME_BODY, FRAME_HEARTBEAT, FRAME_END, FRAME_OVERHEAD, FRAME_MIN_SIZE,
  HEARTBEAT_FRAME, REPLY, METHODS, CONTENT_METHODS, AmqpError, Enc, Dec,
  methodFrame, decodeMethod, headerFrame, decodeHeader, bodyFrames, FrameReader,
};
