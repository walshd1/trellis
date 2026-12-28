/* Fuzz target "amqp-codec": the frame reader and decoders of the RabbitMQ bus adapter (server/src/bus/amqp-codec.js
 * FrameReader, decodeMethod, decodeHeader), what every byte from the broker goes through, and the writers
 * (methodFrame, headerFrame, bodyFrames).
 * Inputs {k, n, mutate, chunks, maxFrame}; generated. A stream of n frames: methods from the whole method table with
 * generated arguments (field tables nested up to the depth limit with every value type the writer has, nasty keys and
 * strings), content headers with generated properties, body frames and heartbeats. Now and then its bytes are mutated;
 * the stream is fed to one FrameReader in random chunk sizes.
 * Properties: only AmqpError is thrown; no frame larger than the reader's frame-max is returned and the reader never holds
 * more than one frame plus one chunk; each frame payload's decoder (method or header) only refuses with AmqpError;
 * unmutated input gives back exactly the frames written, and decoding then re-encoding each method and header gives the
 * same bytes.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const A = require("../../../server/src/bus/amqp-codec.js");
const M = require("../lib/mutate.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const NAMES = Object.keys(A.METHODS);
const str = (r, max) => { let s = r.chance(0.3) ? r.pick(M.NASTY_STRINGS).replace(/[\uD800-\uDFFF]/g, "") : "q" + r.int(1e6); while (Buffer.byteLength(s) > max) s = s.slice(0, -1); return s; };
/** A field value the writer encodes and the reader gives back unchanged. */
function value(r, depth) {
  switch (r.int(depth > 3 ? 5 : 8)) {
    case 0: return str(r, 300);
    case 1: return r.chance(0.5);
    case 2: return r.pick([0, -1, 2147483647, -2147483648, 2147483648, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, r.int(1e6)]);
    case 3: return null;
    case 4: return Buffer.from(Array.from({ length: r.int(20) }, () => r.int(256)));
    case 5: return Array.from({ length: r.int(4) }, () => value(r, depth + 1));
    default: return table(r, depth + 1);
  }
}
/** A field table (null prototype, as the reader makes them). */
function table(r, depth = 0) {
  const t = Object.create(null);
  for (let i = r.int(4); i > 0; i--) t[str(r, 40)] = value(r, depth);
  return t;
}
const ARG = { octet: r => r.int(256), short: r => r.int(65536), long: r => r.int(2 ** 32), longlong: r => r.pick([0, 1, r.int(2 ** 31), Number.MAX_SAFE_INTEGER]), shortstr: r => str(r, 255), longstr: r => Buffer.from(str(r, 500)), table: r => table(r), bit: r => r.chance(0.5) };
/** One generated frame's bytes. */
function frame(r) {
  const ch = r.int(4);
  switch (r.int(6)) {
    case 0: case 1: case 2: { const def = A.METHODS[r.pick(NAMES)]; const args = {}; for (const f of def.fields) args[f.n] = ARG[f.t](r); return A.methodFrame(ch, def.name, args); }
    case 3: { const props = {}; for (const [n, t] of [["contentType", "shortstr"], ["headers", "table"], ["deliveryMode", "octet"], ["messageId", "shortstr"], ["timestamp", "longlong"], ["appId", "shortstr"]]) if (r.chance(0.5)) props[n] = ARG[t](r); return A.headerFrame(ch, r.int(1e6), props); }
    case 4: return Buffer.concat(A.bodyFrames(ch, Buffer.alloc(1 + r.int(200), r.int(256)), 4096).slice(0, 3));
    default: return A.HEARTBEAT_FRAME;
  }
}

module.exports = {
  ci: 600,
  corpus: () => [],
  generate(rng) { return { k: rng.int(2 ** 31), n: 1 + rng.int(6), mutate: rng.chance(0.6), chunks: rng.pick([1, 3, 7, 64, 1e9]), maxFrame: rng.pick([A.FRAME_MIN_SIZE, 131072]) }; },
  run(x) {
    const r = Rng(x.k >>> 0);
    const frames = Array.from({ length: x.n }, () => frame(r));
    const clean = Buffer.concat(frames);
    const buf = x.mutate ? Buffer.from(M.mutateBytes(r, new Uint8Array(clean), [])) : clean;
    const fr = new A.FrameReader(x.maxFrame), got = [];
    let threw = false;
    try {
      for (let at = 0; at < buf.length;) {
        const step = Math.max(1, Math.min(buf.length - at, x.chunks === 1e9 ? buf.length : 1 + r.int(x.chunks)));
        got.push(...fr.push(buf.subarray(at, at + step))); at += step;
        assert(fr.len <= x.maxFrame + step, `the reader holds ${fr.len} bytes (frame-max ${x.maxFrame}, chunk ${step})`);
      }
    } catch (e) {
      threw = true;
      assert(e instanceof A.AmqpError, `FrameReader throws only AmqpError, not ${e && e.name}: ${e && e.message}`);
      assert(x.mutate || clean.length + 8 > x.maxFrame, `unmutated input was refused: ${e.message}`);
    }
    for (const f of got) {
      assert(f.payload.length + A.FRAME_OVERHEAD <= x.maxFrame, `a frame of ${f.payload.length + A.FRAME_OVERHEAD} bytes passed frame-max ${x.maxFrame}`);
      let d = null;
      try { d = f.type === A.FRAME_METHOD ? A.decodeMethod(f.payload) : f.type === A.FRAME_HEADER ? A.decodeHeader(f.payload) : null; } catch (e) {
        assert(e instanceof A.AmqpError, `the frame decoders throw only AmqpError, not ${e && e.name}: ${e && e.message}`);
        assert(x.mutate, `an unmutated frame was refused: ${e.message}`);
        continue;
      }
      if (x.mutate || !d) continue;
      const again = f.type === A.FRAME_METHOD ? A.methodFrame(f.channel, d.name, d.args) : A.headerFrame(f.channel, d.bodySize, d.props);
      assert(Buffer.compare(again.subarray(7, 7 + f.payload.length), f.payload) === 0 && again.length === f.payload.length + A.FRAME_OVERHEAD, `decode then encode changes a ${f.type === A.FRAME_METHOD ? d.name : "content header"} frame`);
    }
    if (!x.mutate && !threw) assert(Buffer.compare(Buffer.concat(got.map(f => { const h = Buffer.alloc(7); h[0] = f.type; h.writeUInt16BE(f.channel, 1); h.writeUInt32BE(f.payload.length, 3); return Buffer.concat([h, f.payload, Buffer.from([A.FRAME_END])]); })), clean) === 0, "the frames read are exactly the frames written");
  },
};
