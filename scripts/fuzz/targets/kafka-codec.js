/* Fuzz target "kafka-codec": the record-batch reader of the Kafka bus adapter (server/src/bus/kafka-codec.js
 * decodeRecordBatches, what a fetch response's records field goes through) and its writer (encodeRecordBatch).
 * Inputs {k, batches, gzip, mutate, fixCrc, cut}; generated. One to three batches of generated records (keys and values
 * null, empty or up to 300 random bytes; headers with nasty names and null values), plain or gzip-compressed, are
 * written back to back; then, now and then, their bytes are mutated (with the first batch's CRC-32C recomputed half the
 * time, so the mutation reaches the record parser instead of stopping at the checksum) or cut short.
 * Properties: decodeRecordBatches only refuses with KafkaProtocolError; it takes no longer than a bound per kB; what it
 * returns never holds more bytes than the input (or the decompression limit for a compressed batch); unmutated input
 * reads back as exactly the records written, and a batch cut at the end is dropped, not misread.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const K = require("../../../server/src/bus/kafka-codec.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const LIMIT = 1024 * 1024; // the decompression limit the target passes (the adapter's default is 64 MiB)
const bytes = r => (r.chance(0.15) ? null : Buffer.from(Array.from({ length: r.pick([0, 1, 7, 64, 300]) }, () => r.int(256))));
/** Generated records for one batch. */
function records(r) {
  return Array.from({ length: 1 + r.int(5) }, () => ({
    key: bytes(r), value: bytes(r), timestamp: 1_700_000_000_000 + r.int(1e9),
    headers: Array.from({ length: r.int(3) }, () => [r.pick(M.NASTY_STRINGS), r.chance(0.2) ? null : bytes(r) || Buffer.alloc(0)]),
  }));
}
/** The batches of input x and their bytes. */
function build(x) {
  const r = Rng(x.k >>> 0), batches = [];
  let off = 0;
  for (let i = 0; i < x.batches; i++) { const recs = records(r); batches.push({ baseOffset: off, recs, buf: K.encodeRecordBatch({ records: recs, baseOffset: off, compression: x.gzip ? "gzip" : "none" }) }); off += recs.length; }
  return { r, batches, buf: Buffer.concat(batches.map(b => b.buf)) };
}
const held = batches => batches.reduce((n, b) => n + b.records.reduce((m, rec) => m + (rec.key ? rec.key.length : 0) + (rec.value ? rec.value.length : 0) + rec.headers.reduce((h, [k, v]) => h + Buffer.byteLength(k) + (v ? v.length : 0), 0), 0), 0);
const sameBytes = (a, b) => (a === null || b === null ? a === b : Buffer.compare(a, b) === 0);

module.exports = {
  ci: 600,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), batches: 1 + rng.int(3), gzip: rng.chance(0.3), mutate: rng.chance(0.6), fixCrc: rng.chance(0.5), cut: rng.chance(0.15) }; },
  run(x) {
    const { r, batches, buf: clean } = build(x);
    let buf = clean;
    if (x.mutate) {
      buf = Buffer.from(M.mutateBytes(r, new Uint8Array(clean), []));
      if (x.fixCrc && buf.length >= 21) { const end = Math.min(buf.length, 12 + Math.max(0, buf.readInt32BE(8))); if (end > 21) buf.writeUInt32BE(K.crc32c(buf, 21, end), 17); }
    } else if (x.cut) buf = clean.subarray(0, clean.length - 1 - r.int(Math.min(40, clean.length - 1)));
    const t0 = process.hrtime.bigint();
    let got = null, err = null;
    try { got = K.decodeRecordBatches(buf, { maxDecompressed: LIMIT }); } catch (e) { err = e; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert(ms < 200 + buf.length / 50, `decodeRecordBatches took ${Math.round(ms)} ms for ${buf.length} bytes`);
    if (err) {
      assert(err instanceof K.KafkaProtocolError, `only KafkaProtocolError is thrown, not ${err.name}: ${err.message}`);
      assert(x.mutate, `unmutated input was refused: ${err.message}`);
      return;
    }
    assert(Array.isArray(got), "decodeRecordBatches returns a list");
    assert(held(got) <= buf.length + (x.gzip ? LIMIT * got.length : 0), "the records hold no more bytes than the input");
    if (x.mutate) return;
    const whole = x.cut ? batches.slice(0, -1) : batches; // a cut drops the last batch only
    assert(got.length === whole.length, `${got.length} batches read, ${whole.length} written whole`);
    got.forEach((b, i) => {
      const w = whole[i];
      assert(b.baseOffset === w.baseOffset && b.records.length === w.recs.length, `batch ${i}: offset or record count differs`);
      b.records.forEach((rec, j) => {
        const want = w.recs[j];
        assert(rec.offset === w.baseOffset + j && rec.timestamp === want.timestamp, `batch ${i} record ${j}: offset or timestamp differs`);
        assert(sameBytes(rec.key, want.key) && sameBytes(rec.value, want.value), `batch ${i} record ${j}: key or value differs`);
        assert(rec.headers.length === want.headers.length && rec.headers.every(([k, v], h) => k === Buffer.from(want.headers[h][0], "utf8").toString("utf8") && sameBytes(v, want.headers[h][1])), `batch ${i} record ${j}: headers differ`);
      });
    });
  },
};
