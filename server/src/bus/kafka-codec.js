"use strict";
/** Kafka wire primitives for the Kafka bus adapter (kafka.js): big-endian integers, zig-zag varints, strings, byte arrays
 *  and arrays in the non-flexible encodings of the Apache Kafka protocol guide; CRC-32C (Castagnoli); the Java client's
 *  murmur2 key partitioner; and RecordBatch v2 (magic 2) encode / decode with record headers. Written from the protocol
 *  guide (kafka.apache.org/protocol, "Protocol Primitive Types" and "Record Batch") and KIP-98 / KIP-82.
 *  The Reader treats every buffer as untrusted: each read is bounds-checked, lengths below -1 are refused, array counts
 *  may not exceed the bytes left, and a failure throws KafkaProtocolError (the connection is then dropped). */
const zlib = require("node:zlib");

class KafkaProtocolError extends Error {
  constructor(msg) { super(msg); this.name = "KafkaProtocolError"; this.code = "KAFKA_MALFORMED"; }
}

class Writer {
  constructor(size = 256) { this.buf = Buffer.allocUnsafe(size); this.pos = 0; }
  ensure(n) {
    if (this.pos + n <= this.buf.length) return;
    let s = this.buf.length * 2; while (s < this.pos + n) s *= 2;
    const b = Buffer.allocUnsafe(s); this.buf.copy(b, 0, 0, this.pos); this.buf = b;
  }
  int8(v) { this.ensure(1); this.buf.writeInt8(v, this.pos); this.pos += 1; return this; }
  bool(v) { return this.int8(v ? 1 : 0); }
  int16(v) { this.ensure(2); this.buf.writeInt16BE(v, this.pos); this.pos += 2; return this; }
  int32(v) { this.ensure(4); this.buf.writeInt32BE(v, this.pos); this.pos += 4; return this; }
  uint32(v) { this.ensure(4); this.buf.writeUInt32BE(v >>> 0, this.pos); this.pos += 4; return this; }
  int64(v) { this.ensure(8); this.buf.writeBigInt64BE(BigInt(v), this.pos); this.pos += 8; return this; }
  uvarint(v) {
    v >>>= 0; this.ensure(5);
    while (v > 0x7f) { this.buf[this.pos++] = (v & 0x7f) | 0x80; v >>>= 7; }
    this.buf[this.pos++] = v; return this;
  }
  varint(v) { return this.uvarint(((v << 1) ^ (v >> 31)) >>> 0); }
  varlong(v) {
    const b = BigInt(v); let z = BigInt.asUintN(64, (b << 1n) ^ (b >> 63n)); this.ensure(10);
    while (z > 0x7fn) { this.buf[this.pos++] = Number(z & 0x7fn) | 0x80; z >>= 7n; }
    this.buf[this.pos++] = Number(z); return this;
  }
  raw(b) { this.ensure(b.length); b.copy(this.buf, this.pos); this.pos += b.length; return this; }
  string(s) {
    if (s === null || s === undefined) return this.int16(-1);
    const b = Buffer.from(String(s), "utf8"); if (b.length > 0x7fff) throw new RangeError("string too long");
    return this.int16(b.length).raw(b);
  }
  bytes(b) { if (b === null || b === undefined) return this.int32(-1); return this.int32(b.length).raw(b); }
  array(items, fn) { if (items === null || items === undefined) return this.int32(-1); this.int32(items.length); for (const x of items) fn(this, x); return this; }
  /** varint-length-prefixed bytes as used inside records (-1 = null) */
  vbytes(b) { if (b === null || b === undefined) return this.varint(-1); return this.varint(b.length).raw(b); }
  result() { return this.buf.subarray(0, this.pos); }
}

class Reader {
  constructor(buf, pos = 0, end = buf.length) { this.buf = buf; this.pos = pos; this.end = end; }
  remaining() { return this.end - this.pos; }
  need(n) { if (!(n >= 0) || this.pos + n > this.end) throw new KafkaProtocolError("truncated or malformed field"); }
  int8() { this.need(1); const v = this.buf.readInt8(this.pos); this.pos += 1; return v; }
  bool() { return this.int8() !== 0; }
  int16() { this.need(2); const v = this.buf.readInt16BE(this.pos); this.pos += 2; return v; }
  int32() { this.need(4); const v = this.buf.readInt32BE(this.pos); this.pos += 4; return v; }
  uint32() { this.need(4); const v = this.buf.readUInt32BE(this.pos); this.pos += 4; return v; }
  /** int64 as a Number; values beyond 2^53 are refused (offsets, timestamps and producer ids stay far below) */
  int64() {
    this.need(8); const v = this.buf.readBigInt64BE(this.pos); this.pos += 8;
    if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER)) throw new KafkaProtocolError("int64 out of range");
    return Number(v);
  }
  uvarint() {
    let v = 0, shift = 0;
    for (let i = 0; i < 5; i++) {
      this.need(1); const b = this.buf[this.pos++];
      v |= (b & 0x7f) << shift; if (!(b & 0x80)) return v >>> 0; shift += 7;
    }
    throw new KafkaProtocolError("varint too long");
  }
  varint() { const z = this.uvarint(); return (z >>> 1) ^ -(z & 1); }
  varlong() {
    let z = 0n, shift = 0n;
    for (let i = 0; i < 10; i++) {
      this.need(1); const b = this.buf[this.pos++];
      z |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) {
        const v = (z >> 1n) ^ -(z & 1n);
        if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER)) throw new KafkaProtocolError("varlong out of range");
        return Number(v);
      }
      shift += 7n;
    }
    throw new KafkaProtocolError("varlong too long");
  }
  raw(n) { this.need(n); const b = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return b; }
  string() {
    const n = this.int16(); if (n === -1) return null;
    if (n < -1) throw new KafkaProtocolError("negative string length");
    return this.raw(n).toString("utf8");
  }
  bytes() {
    const n = this.int32(); if (n === -1) return null;
    if (n < -1) throw new KafkaProtocolError("negative bytes length");
    return this.raw(n);
  }
  array(fn) {
    const n = this.int32(); if (n === -1) return null;
    if (n < -1 || n > this.remaining()) throw new KafkaProtocolError("bad array length");
    const out = new Array(n); for (let i = 0; i < n; i++) out[i] = fn(this); return out;
  }
  vbytes() {
    const n = this.varint(); if (n === -1) return null;
    if (n < -1) throw new KafkaProtocolError("negative varint length");
    return this.raw(n);
  }
}

/* ---------- CRC-32C (Castagnoli, reflected polynomial 0x82F63B78) ---------- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; t[i] = c; }
  return t;
})();
function crc32c(buf, start = 0, end = buf.length) {
  let c = -1;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/* ---------- murmur2 as in the Java client's Utils.murmur2 / DefaultPartitioner ---------- */
function murmur2(data) {
  const len = data.length, m = 0x5bd1e995;
  let h = (0x9747b28c ^ len) | 0;
  const n4 = len >> 2;
  for (let i = 0; i < n4; i++) {
    const o = i * 4;
    let k = data[o] | (data[o + 1] << 8) | (data[o + 2] << 16) | (data[o + 3] << 24);
    k = Math.imul(k, m); k ^= k >>> 24; k = Math.imul(k, m);
    h = Math.imul(h, m); h ^= k;
  }
  const t = len & ~3;
  switch (len & 3) {
    case 3: h ^= data[t + 2] << 16; // falls through
    case 2: h ^= data[t + 1] << 8; // falls through
    case 1: h ^= data[t]; h = Math.imul(h, m);
  }
  h ^= h >>> 13; h = Math.imul(h, m); h ^= h >>> 15;
  return h | 0;
}
/** the partition for a non-null key: toPositive(murmur2(utf8 key)) % partitions, exactly as the Java client */
function partitionForKey(key, partitions) {
  const b = Buffer.isBuffer(key) ? key : Buffer.from(String(key), "utf8");
  return (murmur2(b) & 0x7fffffff) % partitions;
}

/* ---------- RecordBatch v2 ---------- */
const COMPRESSION = { none: 0, gzip: 1, snappy: 2, lz4: 3, zstd: 4 };
const BATCH_HEADER = 61; // baseOffset .. recordsCount
const ATTR_TRANSACTIONAL = 0x10, ATTR_CONTROL = 0x20;

/** records: [{ key: Buffer|null, value: Buffer|null, headers: [[name, Buffer|null]], timestamp? }] */
function encodeRecordBatch({ records, baseOffset = 0, producerId = -1, producerEpoch = -1, baseSequence = -1, compression = "none", partitionLeaderEpoch = -1, now = Date.now() }) {
  if (!records.length) throw new RangeError("empty batch");
  const baseTs = records[0].timestamp ?? now;
  let maxTs = baseTs;
  const rw = new Writer(256);
  records.forEach((rec, i) => {
    const ts = rec.timestamp ?? now; if (ts > maxTs) maxTs = ts;
    const body = new Writer(64);
    body.int8(0).varlong(ts - baseTs).varint(i).vbytes(rec.key ?? null).vbytes(rec.value ?? null);
    const hs = rec.headers || [];
    body.varint(hs.length);
    for (const [k, v] of hs) { const kb = Buffer.from(String(k), "utf8"); body.varint(kb.length).raw(kb).vbytes(v === null || v === undefined ? null : Buffer.isBuffer(v) ? v : Buffer.from(String(v), "utf8")); }
    const b = body.result(); rw.varint(b.length).raw(b);
  });
  let payload = rw.result();
  const codec = COMPRESSION[compression] ?? 0;
  if (codec === 1) payload = zlib.gzipSync(payload);
  else if (codec !== 0) throw new RangeError("unsupported compression for produce: " + compression);
  const w = new Writer(BATCH_HEADER + payload.length);
  w.int64(baseOffset).int32(BATCH_HEADER - 12 + payload.length).int32(partitionLeaderEpoch).int8(2).uint32(0);
  const crcStart = w.pos;
  w.int16(codec).int32(records.length - 1).int64(baseTs).int64(maxTs).int64(producerId).int16(producerEpoch).int32(baseSequence).int32(records.length).raw(payload);
  const out = w.result();
  out.writeUInt32BE(crc32c(out, crcStart), 17);
  return out;
}

function decompress(codec, data, maxBytes) {
  const opt = { maxOutputLength: maxBytes };
  try {
    if (codec === 1) return zlib.gunzipSync(data, opt);
    if (codec === 4 && typeof zlib.zstdDecompressSync === "function") return zlib.zstdDecompressSync(data, opt);
  } catch (e) { throw new KafkaProtocolError("record batch decompression failed (" + (e.code || e.message) + ")"); }
  const name = Object.keys(COMPRESSION).find(k => COMPRESSION[k] === codec) || String(codec);
  const err = new KafkaProtocolError("unsupported record batch compression: " + name);
  err.code = "KAFKA_UNSUPPORTED_COMPRESSION"; throw err;
}

/** Decode the record batches in a fetch response's records field. A trailing partial batch (the broker cuts at the byte
 *  limit) is ignored. Returns [{ baseOffset, lastOffset, control, transactional, producerId, baseSequence, records }]. */
function decodeRecordBatches(buf, { maxDecompressed = 64 * 1024 * 1024 } = {}) {
  const out = [];
  if (!buf) return out;
  let pos = 0;
  while (buf.length - pos >= 17) {
    const baseOffset = new Reader(buf, pos).int64();
    const batchLength = buf.readInt32BE(pos + 8);
    if (batchLength < BATCH_HEADER - 12) throw new KafkaProtocolError("record batch too short");
    if (pos + 12 + batchLength > buf.length) break; // partial batch at the end
    const magic = buf.readInt8(pos + 16);
    if (magic !== 2) throw new KafkaProtocolError("unsupported record batch magic " + magic);
    const end = pos + 12 + batchLength;
    const crc = buf.readUInt32BE(pos + 17);
    if (crc32c(buf, pos + 21, end) !== crc) throw new KafkaProtocolError("record batch CRC mismatch");
    const r = new Reader(buf, pos + 21, end);
    const attributes = r.int16(), lastOffsetDelta = r.int32(), baseTimestamp = r.int64(); r.int64();
    const producerId = r.int64(), producerEpoch = r.int16(), baseSequence = r.int32(), count = r.int32();
    const codec = attributes & 0x07, control = !!(attributes & ATTR_CONTROL);
    const batch = { baseOffset, lastOffset: baseOffset + lastOffsetDelta, control, transactional: !!(attributes & ATTR_TRANSACTIONAL), producerId, producerEpoch, baseSequence, records: [] };
    if (lastOffsetDelta < 0) throw new KafkaProtocolError("negative lastOffsetDelta");
    if (!control) {
      let rr = r;
      if (codec !== 0) { const d = decompress(codec, r.raw(r.remaining()), maxDecompressed); rr = new Reader(d); }
      if (count < 0 || count > rr.remaining()) throw new KafkaProtocolError("bad record count");
      for (let i = 0; i < count; i++) {
        const len = rr.varint(); if (len < 0) throw new KafkaProtocolError("negative record length");
        rr.need(len);
        const rec = new Reader(rr.buf, rr.pos, rr.pos + len); rr.pos += len;
        rec.int8();
        const tsDelta = rec.varlong(), offsetDelta = rec.varint();
        const key = rec.vbytes(), value = rec.vbytes();
        const nh = rec.varint(); if (nh < 0 || nh > rec.remaining()) throw new KafkaProtocolError("bad header count");
        const headers = [];
        for (let j = 0; j < nh; j++) {
          const kl = rec.varint(); if (kl < 0) throw new KafkaProtocolError("bad header key");
          headers.push([rec.raw(kl).toString("utf8"), rec.vbytes()]);
        }
        batch.records.push({ offset: baseOffset + offsetDelta, timestamp: baseTimestamp + tsDelta, key, value, headers });
      }
    }
    out.push(batch);
    pos = end;
  }
  return out;
}

module.exports = { Writer, Reader, KafkaProtocolError, crc32c, murmur2, partitionForKey, encodeRecordBatch, decodeRecordBatches, COMPRESSION, BATCH_HEADER };
