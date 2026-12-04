/* Vendored from the Trellis app (lib/qr.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// @ts-check
/* Trellis QR code encoder (docs/P2P-MULTIUSER-PLAN.md 1.2 / 1.5: the pairing offer as a QR code; CONTRACT.md "Peer sync").
 * Pure: no I/O, no globals besides its own name; a classic script in the page (loaded on demand with the pairing screens)
 * and a CommonJS module in Node (app/test/qr.test.js). Clean room: written from the public description of the QR Code
 * symbology (ISO/IEC 18004 model 2), not from any other implementation.
 *
 * What it does:
 *   - one segment per symbol: numeric (digits only), alphanumeric (0-9 A-Z space $ % * + - . / :, the base45 alphabet, so a
 *     pairing text "TRELLIS-P2P:..." needs no byte mode) or byte (UTF-8);
 *   - versions 1–40, error correction L / M / Q / H; the smallest version that holds the text at the requested level;
 *   - Reed–Solomon over GF(256) (field polynomial x^8 + x^4 + x^3 + x^2 + 1, generator roots α^0 … α^(n-1)), the data
 *     split into blocks (the shorter blocks first, the longer ones hold one more data codeword) and interleaved;
 *   - function patterns (finders, separators, timing, alignment, the dark module), format information (BCH(15,5), generator
 *     0x537, mask 0x5412) twice, version information (BCH(18,6), generator 0x1F25) from version 7;
 *   - the eight data masks, the one with the lowest penalty (runs, 2×2 blocks, finder-like patterns, dark balance) is used.
 * decode(symbol) reads a module matrix back (format information, unmasking, the zig-zag order, de-interleaving, a
 * Reed–Solomon syndrome check, the segment): it is for the tests and for a pasted matrix, not for camera images (a camera
 * scan uses the browser's BarcodeDetector where there is one).
 *
 * API: TrellisQR.encode(text, {ecl?: "L"|"M"|"Q"|"H" (default "M"), minVersion?, maxVersion?, mask?})
 *        → {version, ecl, mask, size, modules: Uint8Array(size*size) (1 = dark, row-major), mode}
 *      TrellisQR.toSvg(symbol, {border?: 4, scale?: 4, dark?, light?}) → an SVG string (one path)
 *      TrellisQR.decode({size, modules}) → {text, version, ecl, mask, mode}; throws {code: "qr_*"}
 *      internals for tests: build (the codewords), dataCellCount, gfMul, rsRemainder, rsGenerator, formatBits, versionBits, capacity,
 *      alignmentPositions, codewords, rawModules, segment */
"use strict";
const TrellisQR = (() => {
  const ECL = { L: 0, M: 1, Q: 2, H: 3 };
  const ECL_FORMAT = [1, 0, 3, 2]; // the two format bits of L, M, Q, H
  /* Error-correction codewords per block and number of blocks, by level (L, M, Q, H) and version 1–40 (the symbol's
     block structure; the data codewords follow from the symbol's raw capacity). */
  const EC_PER_BLOCK = [
    [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const BLOCKS = [
    [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];
  const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  const MODE = { numeric: 1, alnum: 2, byte: 4 };
  const err = (/** @type {string} */ code, /** @type {string} */ message) => ({ code, message });

  /* ---------- GF(256) and Reed–Solomon ---------- */
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
  /** @param {number} a @param {number} b */
  const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  /** Generator polynomial of degree n, highest coefficient first (the leading 1 left out): ∏ (x − α^i), i < n. @param {number} n */
  function rsGenerator(n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= gfMul(g[j], EXP[i]); } g = next; }
    return g.slice(1);
  }
  /** The n error-correction codewords of data (the remainder of data·x^n divided by the generator). @param {ArrayLike<number>} data @param {number} n */
  function rsRemainder(data, n) {
    const g = rsGenerator(n); const r = new Array(n).fill(0);
    for (let i = 0; i < data.length; i++) { const f = data[i] ^ r[0]; r.shift(); r.push(0); if (f) for (let j = 0; j < n; j++) r[j] ^= gfMul(g[j], f); }
    return r;
  }

  /* ---------- symbol geometry ---------- */
  const sizeOf = (/** @type {number} */ v) => 17 + 4 * v;
  /** Centre coordinates of the alignment patterns of version v (rows and columns alike). @param {number} v */
  function alignmentPositions(v) {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2, size = sizeOf(v);
    const step = v === 32 ? 26 : Math.ceil((size - 13) / (2 * n - 2)) * 2;
    const out = [6]; for (let i = 0, p = size - 7; i < n - 1; i++, p -= step) out.splice(1, 0, p);
    return out;
  }
  /** Modules left for data and error correction in version v (all minus the function patterns and the format / version areas). @param {number} v */
  function rawModules(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  /** {total, data, ec, blocks} codewords of (v, ecl). @param {number} v @param {number} e */
  function codewords(v, e) {
    const total = Math.floor(rawModules(v) / 8), ec = EC_PER_BLOCK[e][v - 1], blocks = BLOCKS[e][v - 1];
    return { total, ec, blocks, data: total - ec * blocks };
  }
  /** BCH-coded format information (15 bits, masked). @param {number} e level index @param {number} mask */
  function formatBits(e, mask) {
    const d = (ECL_FORMAT[e] << 3) | mask; let r = d << 10;
    for (let i = 14; i >= 10; i--) if ((r >>> i) & 1) r ^= 0x537 << (i - 10);
    return ((d << 10) | r) ^ 0x5412;
  }
  /** BCH-coded version information (18 bits). @param {number} v */
  function versionBits(v) {
    let r = v << 12;
    for (let i = 17; i >= 12; i--) if ((r >>> i) & 1) r ^= 0x1f25 << (i - 12);
    return (v << 12) | r;
  }

  /* ---------- segment ---------- */
  /** @param {string} text */
  function modeOf(text) { if (/^[0-9]*$/.test(text)) return "numeric"; if ([...text].every(c => ALNUM.includes(c))) return "alnum"; return "byte"; }
  /** @param {string} mode @param {number} v */
  function countBits(mode, v) { const k = v < 10 ? 0 : v < 27 ? 1 : 2; return mode === "numeric" ? [10, 12, 14][k] : mode === "alnum" ? [9, 11, 13][k] : [8, 16, 16][k]; }
  /** Bits of one segment (without the count, which depends on the version): {mode, count, bits: number[]}. @param {string} text */
  function segment(text) {
    const mode = modeOf(text); /** @type {number[]} */ const bits = [];
    const put = (/** @type {number} */ val, /** @type {number} */ n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    let count;
    if (mode === "numeric") { count = text.length; for (let i = 0; i < text.length; i += 3) { const g = text.slice(i, i + 3); put(Number(g), g.length * 3 + 1); } }
    else if (mode === "alnum") { count = text.length; for (let i = 0; i < text.length; i += 2) { const a = ALNUM.indexOf(text[i]); if (i + 1 < text.length) put(a * 45 + ALNUM.indexOf(text[i + 1]), 11); else put(a, 6); } }
    else { const b = new TextEncoder().encode(text); count = b.length; b.forEach(x => put(x, 8)); }
    return { mode, count, bits };
  }
  /** Data capacity in bits of (v, e). */
  const capacity = (/** @type {number} */ v, /** @type {number} */ e) => codewords(v, e).data * 8;

  /* ---------- the module matrix ---------- */
  /** @param {number} v */
  function emptySymbol(v) {
    const size = sizeOf(v); const m = new Uint8Array(size * size), fn = new Uint8Array(size * size);
    const set = (/** @type {number} */ r, /** @type {number} */ c, /** @type {number} */ dark) => { m[r * size + c] = dark ? 1 : 0; fn[r * size + c] = 1; };
    // finder patterns with their separators (7×7 rings, a light border inside the symbol)
    for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc; if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const ring = Math.max(Math.abs(dr - 3), Math.abs(dc - 3)); set(r, c, ring !== 2 && ring !== 4 ? 1 : 0);
      }
    }
    // timing patterns
    for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0 ? 1 : 0); set(i, 6, i % 2 === 0 ? 1 : 0); }
    // alignment patterns (5×5), except where they would cover a finder
    const al = alignmentPositions(v);
    for (const r of al) for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0);
    }
    // reserve the format areas (written later) and the dark module
    for (let i = 0; i < 9; i++) { if (!fn[8 * size + i]) set(8, i, 0); if (!fn[i * size + 8]) set(i, 8, 0); }
    for (let i = 0; i < 8; i++) { set(8, size - 1 - i, 0); set(size - 1 - i, 8, 0); }
    set(size - 8, 8, 1);
    // version information areas (version 7 and up)
    if (v >= 7) { const vb = versionBits(v); for (let i = 0; i < 18; i++) { const bit = (vb >>> i) & 1, a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, bit); set(b, a, bit); } }
    return { size, m, fn };
  }
  /** Where format bit i (0 = least significant) goes, for both copies: [[row, col], [row, col]]. @param {number} size @param {number} i */
  function formatCells(size, i) {
    const first = i < 6 ? [i, 8] : i === 6 ? [7, 8] : i === 7 ? [8, 8] : i === 8 ? [8, 7] : [8, 14 - i];
    const second = i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8];
    return [first, second];
  }
  /** @param {number} size @param {Uint8Array} m @param {number} bits */
  function writeFormat(size, m, bits) { for (let i = 0; i < 15; i++) { const b = (bits >>> i) & 1; for (const [r, c] of formatCells(size, i)) m[r * size + c] = b; } }
  /** The data cells in placement order: two-module columns from the right, up and down in turn, skipping the timing column. @param {number} size @param {Uint8Array} fn */
  function dataCells(size, fn) {
    /** @type {number[]} */ const out = [];
    for (let right = size - 1, k = 0; right >= 1; right -= 2, k++) {
      if (right === 6) right = 5;
      const up = ((right + 1) & 2) === 0;
      for (let t = 0; t < size; t++) { const r = up ? size - 1 - t : t; for (const c of [right, right - 1]) if (!fn[r * size + c]) out.push(r * size + c); }
    }
    return out;
  }
  const MASKS = [
    (/** @type {number} */ r, /** @type {number} */ c) => (r + c) % 2 === 0,
    (/** @type {number} */ r) => r % 2 === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => c % 3 === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => (r + c) % 3 === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (/** @type {number} */ r, /** @type {number} */ c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  /** @param {number} size @param {Uint8Array} m @param {Uint8Array} fn @param {number} k */
  function applyMask(size, m, fn, k) { for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fn[r * size + c] && MASKS[k](r, c)) m[r * size + c] ^= 1; }
  /** Penalty score of a finished symbol (lower is easier to read). @param {number} size @param {Uint8Array} m */
  function penalty(size, m) {
    let p = 0; const at = (/** @type {number} */ r, /** @type {number} */ c) => m[r * size + c];
    const lines = (/** @type {boolean} */ rows) => {
      for (let a = 0; a < size; a++) {
        let run = 0, last = -1; const line = [];
        for (let b = 0; b < size; b++) { const x = rows ? at(a, b) : at(b, a); line.push(x); if (x === last) run++; else { if (run >= 5) p += run - 2; run = 1; last = x; } }
        if (run >= 5) p += run - 2;
        // 1:1:3:1:1 finder-like runs with four light modules on one side
        const s = "0000" + line.join("") + "0000";
        for (let i = s.indexOf("1011101"); i >= 0; i = s.indexOf("1011101", i + 1)) if (s.slice(i - 4, i) === "0000" || s.slice(i + 7, i + 11) === "0000") p += 40;
      }
    };
    lines(true); lines(false);
    for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) { const x = at(r, c); if (x === at(r, c + 1) && x === at(r + 1, c) && x === at(r + 1, c + 1)) p += 3; }
    let dark = 0; for (let i = 0; i < m.length; i++) dark += m[i];
    p += 10 * Math.floor(Math.abs(dark * 20 - m.length * 10) / m.length);
    return p;
  }

  /** The codewords of text: {version, e, data, blocks: [{d, ec}], seq (interleaved)}. @param {string} text @param {{ecl?: string, minVersion?: number, maxVersion?: number}} [o] */
  function build(text, o = {}) {
    text = String(text);
    const e = ECL[/** @type {"L"|"M"|"Q"|"H"} */ (o.ecl || "M")]; if (e === undefined) throw err("qr_ecl", "Unknown error correction level.");
    const seg = segment(text);
    let v = Math.max(1, o.minVersion || 1); const maxV = Math.min(40, o.maxVersion || 40);
    for (; v <= maxV; v++) { const cb = countBits(seg.mode, v); if (seg.count < 2 ** cb && 4 + cb + seg.bits.length <= capacity(v, e)) break; }
    if (v > maxV) throw err("qr_too_long", "The text is too long for a QR code.");
    const cw = codewords(v, e), cap = cw.data * 8;
    /** @type {number[]} */ const bits = [];
    const put = (/** @type {number} */ val, /** @type {number} */ n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(MODE[/** @type {"numeric"|"alnum"|"byte"} */ (seg.mode)], 4); put(seg.count, countBits(seg.mode, v)); seg.bits.forEach(b => bits.push(b));
    put(0, Math.min(4, cap - bits.length)); // terminator
    while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) { let x = 0; for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; data.push(x); }
    for (let pad = 0; data.length < cw.data; pad ^= 1) data.push(pad ? 0x11 : 0xec);
    // blocks: the first ones short, the rest one data codeword longer
    const shortLen = Math.floor(cw.data / cw.blocks), longCount = cw.data % cw.blocks; const blocks = []; let off = 0;
    for (let b = 0; b < cw.blocks; b++) { const len = shortLen + (b >= cw.blocks - longCount ? 1 : 0); const d = data.slice(off, off + len); off += len; blocks.push({ d, ec: rsRemainder(d, cw.ec) }); }
    const seq = [];
    for (let i = 0; i <= shortLen; i++) for (const b of blocks) if (i < b.d.length) seq.push(b.d[i]);
    for (let i = 0; i < cw.ec; i++) for (const b of blocks) seq.push(b.ec[i]);
    return { version: v, e, mode: seg.mode, data, blocks, seq };
  }
  /** Encode text → symbol. @param {string} text @param {{ecl?: string, minVersion?: number, maxVersion?: number, mask?: number}} [o] */
  function encode(text, o = {}) {
    const { version: v, e, mode, seq } = build(text, o);
    const base = emptySymbol(v); const cells = dataCells(base.size, base.fn);
    cells.forEach((cell, i) => { base.m[cell] = i < seq.length * 8 ? (seq[i >> 3] >>> (7 - (i & 7))) & 1 : 0; });
    let best = null;
    for (let k = 0; k < 8; k++) {
      if (o.mask != null && o.mask !== k) continue;
      const m = base.m.slice(); applyMask(base.size, m, base.fn, k); writeFormat(base.size, m, formatBits(e, k));
      const score = penalty(base.size, m);
      if (!best || score < best.score) best = { m, k, score };
    }
    if (!best) throw err("qr_mask", "Not a mask pattern.");
    return { version: v, ecl: "LMQH"[e], mask: best.k, size: base.size, modules: best.m, mode };
  }

  /** An SVG image of a symbol: one path of dark squares on a light square with a quiet zone. @param {{size: number, modules: Uint8Array}} q @param {{border?: number, scale?: number, dark?: string, light?: string}} [o] */
  function toSvg(q, o = {}) {
    const bd = o.border == null ? 4 : o.border, sc = o.scale || 4, n = q.size + 2 * bd;
    let d = "";
    for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.modules[r * q.size + c]) d += "M" + (c + bd) + " " + (r + bd) + "h1v1h-1z";
    const col = (/** @type {any} */ x, /** @type {string} */ dflt) => (typeof x === "string" && /^#[0-9a-fA-F]{3,8}$/.test(x) ? x : dflt);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * sc}" height="${n * sc}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${col(o.light, "#ffffff")}"/><path d="${d}" fill="${col(o.dark, "#000000")}"/></svg>`;
  }

  /** Read a symbol back from its module matrix (no image processing). @param {{size: number, modules: ArrayLike<number>}} q */
  function decode(q) {
    const size = q && q.size; if (!Number.isInteger(size) || size < 21 || size > 177 || (size - 17) % 4 || !q.modules || q.modules.length !== size * size) throw err("qr_size", "Not a QR module matrix.");
    const v = (size - 17) / 4; const m = Uint8Array.from(q.modules, x => (x ? 1 : 0));
    // format information: the copy that is a valid code word (nearest within 3 bit errors)
    const read = (/** @type {number} */ which) => { let x = 0; for (let i = 0; i < 15; i++) { const [r, c] = formatCells(size, i)[which]; x |= m[r * size + c] << i; } return x; };
    let fmt = null;
    for (const raw of [read(0), read(1)]) {
      let bestD = 4;
      for (let e = 0; e < 4; e++) for (let k = 0; k < 8; k++) { let x = raw ^ formatBits(e, k), d = 0; while (x) { d += x & 1; x >>>= 1; } if (d < bestD) { bestD = d; fmt = { e, k }; } }
      if (fmt) break;
    }
    if (!fmt) throw err("qr_format", "The format information is unreadable.");
    const base = emptySymbol(v); const cells = dataCells(size, base.fn);
    const um = m.slice(); applyMask(size, um, base.fn, fmt.k);
    const cw = codewords(v, fmt.e); const seq = new Array(cw.total).fill(0);
    for (let i = 0; i < cw.total * 8; i++) seq[i >> 3] |= um[cells[i]] << (7 - (i & 7));
    // de-interleave and check every block's syndromes
    const shortLen = Math.floor(cw.data / cw.blocks), longCount = cw.data % cw.blocks;
    const lens = []; for (let b = 0; b < cw.blocks; b++) lens.push(shortLen + (b >= cw.blocks - longCount ? 1 : 0));
    const blocks = lens.map(() => /** @type {number[]} */ ([])); let p = 0;
    for (let i = 0; i <= shortLen; i++) for (let b = 0; b < cw.blocks; b++) if (i < lens[b]) blocks[b].push(seq[p++]);
    const ecs = lens.map(() => /** @type {number[]} */ ([]));
    for (let i = 0; i < cw.ec; i++) for (let b = 0; b < cw.blocks; b++) ecs[b].push(seq[p++]);
    const data = [];
    for (let b = 0; b < cw.blocks; b++) {
      const all = blocks[b].concat(ecs[b]);
      for (let i = 0; i < cw.ec; i++) { let s = 0; for (const x of all) s = gfMul(s, EXP[i]) ^ x; if (s) throw err("qr_damaged", "The QR code is damaged (a Reed–Solomon check failed)."); }
      data.push(...blocks[b]);
    }
    // the segment
    let bi = 0; const take = (/** @type {number} */ n) => { let x = 0; for (let i = 0; i < n; i++, bi++) x = (x << 1) | ((data[bi >> 3] >>> (7 - (bi & 7))) & 1); return x; };
    const mi = take(4); const mode = mi === 1 ? "numeric" : mi === 2 ? "alnum" : mi === 4 ? "byte" : null;
    if (!mode) throw err("qr_mode", "This QR code uses a mode Trellis does not read.");
    const count = take(countBits(mode, v)); let text = "";
    if (count * (mode === "byte" ? 8 : mode === "alnum" ? 5.5 : 3.33) > cw.data * 8) throw err("qr_damaged", "The QR code's length field is wrong.");
    if (mode === "numeric") { for (let left = count; left > 0; left -= 3) { const n = Math.min(3, left); text += String(take(n * 3 + 1)).padStart(n, "0"); } }
    else if (mode === "alnum") { for (let left = count; left > 0; left -= 2) { if (left >= 2) { const x = take(11); text += ALNUM[Math.floor(x / 45)] + ALNUM[x % 45]; } else text += ALNUM[take(6)]; } }
    else { const b = new Uint8Array(count); for (let i = 0; i < count; i++) b[i] = take(8); text = new TextDecoder().decode(b); }
    return { text, version: v, ecl: "LMQH"[fmt.e], mask: fmt.k, mode };
  }

  /** Number of modules left for codewords in version v, counted on the symbol itself (tests compare it with rawModules). @param {number} v */
  const dataCellCount = v => { const b = emptySymbol(v); return dataCells(b.size, b.fn).length; };
  return { encode, decode, toSvg, build, dataCellCount, gfMul, rsGenerator, rsRemainder, formatBits, versionBits, capacity, codewords, alignmentPositions, rawModules, ALNUM, segment };
})();
if (typeof module === "object" && module) module.exports = TrellisQR;
