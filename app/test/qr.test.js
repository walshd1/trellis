"use strict";
/* node app/test/qr.test.js — the clean-room QR code encoder (lib/qr.js; docs/P2P-MULTIUSER-PLAN.md step P4, the pairing
   offer as a QR code). Every expected value here is derived in this file from the symbology's rules (bit layouts worked out
   by hand in the comments, the field and the BCH codes recomputed with an independent bit-by-bit implementation), not
   taken from another encoder. QR-01…11. */
const assert = require("node:assert");
const Q = require("../lib/qr.js");

let passed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const bitsOf = s => s.replace(/\s/g, "");
const bytesFrom = bits => { const out = []; for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return out; };
/** A second GF(256) (x^8 + x^4 + x^3 + x^2 + 1), by shift-and-add only: no tables shared with the encoder. */
const mul2 = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a <<= 1; if (a & 0x100) a ^= 0x11d; b >>= 1; } return r; };
const alpha = i => { let x = 1; for (let k = 0; k < i; k++) x = mul2(x, 2); return x; };
/** Horner evaluation of a codeword (highest coefficient first) at x. */
const evalAt = (cw, x) => cw.reduce((s, c) => mul2(s, x) ^ c, 0);
/** BCH remainder of value·x^deg by the generator, bit by bit. */
const bchRem = (value, deg, gen) => { let r = value << deg; const top = 31 - Math.clz32(gen); for (let i = 31 - Math.clz32(r); i >= top; i--) if ((r >>> i) & 1) r ^= gen << (i - top); return r; };
const pop = x => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
const rng = seed => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };

test("QR-01 numeric segment and data codewords of \"01234567\" at 1-M, laid out by hand", () => {
  // mode 0001; count 8 in 10 bits; groups of three digits in 10 bits (012 → 12, 345 → 345), the last two in 7 bits (67)
  const seg = "0001" + "0000001000" + "0000001100" + "0101011001" + "1000011";
  // 1-M holds 16 data codewords (128 bits): terminator 0000, zero-fill to a byte, then the pad bytes 11101100 / 00010001 in turn
  let bits = seg + "0000"; while (bits.length % 8) bits += "0";
  const want = bytesFrom(bits); for (let i = 0; want.length < 16; i++) want.push(i % 2 ? 0x11 : 0xec);
  assert.deepStrictEqual(want.slice(0, 6), [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80]);
  const b = Q.build("01234567", { ecl: "M" });
  assert.strictEqual(b.version, 1); assert.strictEqual(b.mode, "numeric");
  assert.deepStrictEqual(b.data, want);
  assert.strictEqual(Q.segment("01234567").bits.join(""), seg.slice(14));
});

test("QR-02 Reed–Solomon: the error-correction codewords make every block vanish at α^0 … α^(n-1) (checked in a separate field)", () => {
  const b = Q.build("01234567", { ecl: "M" });
  const ec = b.blocks[0].ec; assert.strictEqual(ec.length, 10);
  const cw = b.data.concat(ec);
  for (let i = 0; i < 10; i++) assert.strictEqual(evalAt(cw, alpha(i)), 0, "root α^" + i);
  // the values that check gives for this block (recorded once, from the root condition above)
  assert.deepStrictEqual(ec, [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
  // every block of larger symbols, all four levels
  for (const [text, ecl] of [["HELLO WORLD", "Q"], ["x".repeat(300), "L"], ["TRELLIS-P2P:" + "A1".repeat(150), "M"], ["9".repeat(1200), "H"]]) {
    const bb = Q.build(text, { ecl });
    for (const blk of bb.blocks) { const all = blk.d.concat(blk.ec); for (let i = 0; i < blk.ec.length; i++) assert.strictEqual(evalAt(all, alpha(i)), 0, `${ecl} v${bb.version} root ${i}`); }
  }
  // the generator of degree 7 expands (x − α^0)…(x − α^6): its coefficients are the elementary symmetric sums of the roots
  const g = Q.rsGenerator(7); const roots = [...Array(7).keys()].map(alpha);
  const esym = k => { let s = 0; const pick = (start, left, acc) => { if (!left) { s ^= acc; return; } for (let i = start; i <= roots.length - left; i++) pick(i + 1, left - 1, mul2(acc, roots[i])); }; pick(0, k, 1); return s; };
  assert.deepStrictEqual(g, [1, 2, 3, 4, 5, 6, 7].map(esym));
});

test("QR-03 alphanumeric \"HELLO WORLD\" at 1-Q: pairs in 11 bits, the odd character in 6", () => {
  const v = c => Q.ALNUM.indexOf(c);
  // HE = 17·45 + 14 = 779, LL = 21·45 + 21 = 966, O␣ = 24·45 + 36 = 1116, WO = 32·45 + 24 = 1464, RL = 27·45 + 21 = 1236, D = 13
  assert.strictEqual(v("H") * 45 + v("E"), 779); assert.strictEqual(v(" "), 36);
  const pairs = [779, 966, 1116, 1464, 1236].map(x => x.toString(2).padStart(11, "0")).join("") + (13).toString(2).padStart(6, "0");
  let bits = "0010" + (11).toString(2).padStart(9, "0") + pairs + "0000"; while (bits.length % 8) bits += "0";
  const want = bytesFrom(bits); for (let i = 0; want.length < 13; i++) want.push(i % 2 ? 0x11 : 0xec); // 1-Q: 13 data codewords
  const b = Q.build("HELLO WORLD", { ecl: "Q" });
  assert.strictEqual(b.version, 1); assert.deepStrictEqual(b.data, want);
  assert.deepStrictEqual(want, [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236]);
});

test("QR-04 format information: BCH(15,5) with generator 10100110111, masked with 101010000010010; any two words differ in ≥ 7 bits", () => {
  const lv = { L: 1, M: 0, Q: 3, H: 2 }; const words = [];
  for (const [e, l] of ["L", "M", "Q", "H"].entries()) for (let mask = 0; mask < 8; mask++) {
    const d = (lv[l] << 3) | mask; const w = ((d << 10) | bchRem(d, 10, 0b10100110111)) ^ 0b101010000010010;
    assert.strictEqual(Q.formatBits(e, mask), w, `${l} mask ${mask}`); words.push(w);
  }
  // level M, mask 0 worked by hand: data 00000 → remainder 0 → masked 101010000010010
  assert.strictEqual(Q.formatBits(1, 0).toString(2).padStart(15, "0"), "101010000010010");
  for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) assert.ok(pop(words[i] ^ words[j]) >= 7);
});

test("QR-05 version information: BCH(18,6) with generator 1111100100101 for versions 7–40; any two differ in ≥ 8 bits", () => {
  const ws = [];
  for (let v = 7; v <= 40; v++) { const w = (v << 12) | bchRem(v, 12, 0b1111100100101); assert.strictEqual(Q.versionBits(v), w, "v" + v); ws.push(w); }
  assert.strictEqual(Q.versionBits(7).toString(2).padStart(18, "0"), "000111" + "110010010100");
  for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) assert.ok(pop(ws[i] ^ ws[j]) >= 8);
});

test("QR-06 geometry: modules counted on each symbol (1–40) = the codeword capacity formula, with the remainder bits 0/7/0/3/4/3/0", () => {
  const rem = v => (v === 1 ? 0 : v <= 6 ? 7 : v <= 13 ? 0 : v <= 20 ? 3 : v <= 27 ? 4 : v <= 34 ? 3 : 0);
  for (let v = 1; v <= 40; v++) {
    const n = Q.dataCellCount(v); assert.strictEqual(n, Q.rawModules(v), "v" + v); assert.strictEqual(n % 8, rem(v), "remainder bits of v" + v);
    for (let e = 0; e < 4; e++) { const c = Q.codewords(v, e); assert.strictEqual(c.total, Math.floor(n / 8)); assert.ok(c.data > 0 && c.ec * c.blocks + c.data === c.total); }
  }
  // alignment centres: version 2 → 6, 18; version 7 → 6, 22, 38 (evenly spaced from the far edge, the first at 6)
  assert.deepStrictEqual(Q.alignmentPositions(2), [6, 18]); assert.deepStrictEqual(Q.alignmentPositions(7), [6, 22, 38]);
  for (let v = 2; v <= 40; v++) { const a = Q.alignmentPositions(v); assert.strictEqual(a[0], 6); assert.strictEqual(a[a.length - 1], 17 + 4 * v - 7); const gaps = a.slice(2).map((x, i) => x - a[i + 1]); assert.ok(gaps.every(g => g === gaps[0] && g % 2 === 0), "v" + v); }
  // capacities at the corners of the table: 1-L/M/Q/H hold 19/16/13/9 data codewords, 40-L 2956
  assert.deepStrictEqual([0, 1, 2, 3].map(e => Q.codewords(1, e).data), [19, 16, 13, 9]); assert.strictEqual(Q.codewords(40, 0).data, 2956);
});

test("QR-07 symbol structure: three finders with separators, timing lines, the dark module, two equal format copies", () => {
  const q = Q.encode("TRELLIS-P2P:TEST", { ecl: "M" }); const s = q.size; const at = (r, c) => q.modules[r * s + c];
  for (const [r0, c0] of [[0, 0], [0, s - 7], [s - 7, 0]]) for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3)); assert.strictEqual(at(r0 + r, c0 + c), ring === 2 ? 0 : 1);
  }
  for (let i = 0; i < 8; i++) { assert.strictEqual(at(7, i), 0); assert.strictEqual(at(i, 7), 0); assert.strictEqual(at(7, s - 1 - i), 0); assert.strictEqual(at(s - 8, i), 0); }
  for (let i = 8; i < s - 8; i++) { assert.strictEqual(at(6, i), (i + 1) % 2); assert.strictEqual(at(i, 6), (i + 1) % 2); }
  assert.strictEqual(at(s - 8, 8), 1);
  // format copy 1: row 8 cols 0–5, 7, 8, col 8 rows 7, 5–0 (bit 14 first); copy 2: col 8 from the bottom, then row 8 to the right
  const c1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].map(([r, c]) => at(r, c)).join("");
  const c2 = [...Array(7).keys()].map(i => at(s - 1 - i, 8)).concat([...Array(8).keys()].map(i => at(8, s - 8 + i))).join("");
  assert.strictEqual(c1, c2); assert.strictEqual(c1, Q.formatBits(1, q.mask).toString(2).padStart(15, "0"));
});

test("QR-08 round trips: numeric, alphanumeric and UTF-8 texts at every level, every forced mask, up to version 40", () => {
  const R = rng(7); const ALN = Q.ALNUM;
  const gen = { numeric: n => [...Array(n)].map(() => Math.floor(R() * 10)).join(""), alnum: n => [...Array(n)].map(() => ALN[Math.floor(R() * 45)]).join(""), byte: n => [...Array(n)].map(() => String.fromCodePoint([97 + Math.floor(R() * 26), 0xe9, 0x4e2d, 0x1f600][Math.floor(R() * 4)])).join("") };
  let count = 0;
  for (const mode of Object.keys(gen)) for (const ecl of ["L", "M", "Q", "H"]) for (const len of [1, 7, 40, 150, 600]) {
    const text = gen[mode](len); let q; try { q = Q.encode(text, { ecl }); } catch (e) { if (e.code === "qr_too_long") continue; throw e; }
    const d = Q.decode(q); assert.strictEqual(d.text, text); assert.strictEqual(d.mode, mode); assert.strictEqual(d.ecl, ecl); assert.strictEqual(d.version, q.version); count++;
  }
  for (let m = 0; m < 8; m++) { const q = Q.encode("TRELLIS-P2P:MASK " + m, { mask: m }); assert.strictEqual(q.mask, m); assert.strictEqual(Q.decode(q).text, "TRELLIS-P2P:MASK " + m); }
  const big = gen.byte(800); const qb = Q.encode(big, { ecl: "L" }); assert.ok(qb.version >= 25, "v" + qb.version); assert.strictEqual(Q.decode(qb).text, big);
  assert.ok(count > 50);
});

test("QR-09 damage is detected (a flipped data module fails the Reed–Solomon check); limits and errors are {code}s", () => {
  const q = Q.encode("TRELLIS-P2P:" + "AB".repeat(40)); const m = q.modules.slice(); m[q.size * q.size - 1] ^= 1;
  assert.throws(() => Q.decode({ size: q.size, modules: m }), e => e.code === "qr_damaged");
  assert.throws(() => Q.encode("x".repeat(3000), { ecl: "H" }), e => e.code === "qr_too_long");
  assert.throws(() => Q.encode("A".repeat(400), { maxVersion: 5 }), e => e.code === "qr_too_long");
  assert.throws(() => Q.encode("A", { ecl: "Z" }), e => e.code === "qr_ecl");
  assert.throws(() => Q.decode({ size: 22, modules: new Uint8Array(484) }), e => e.code === "qr_size");
  // a format copy with up to 3 wrong bits is still read
  const q2 = Q.encode("HELLO"); const m2 = q2.modules.slice(); m2[8 * q2.size + 0] ^= 1; m2[8 * q2.size + 1] ^= 1; assert.strictEqual(Q.decode({ size: q2.size, modules: m2 }).text, "HELLO");
});

test("QR-10 a realistic pairing offer (≈ 270 base45 characters) fits a version ≤ 20 symbol at level M, in alphanumeric mode", () => {
  const R = rng(3); const t = "TRELLIS-P2P:" + [...Array(262)].map(() => Q.ALNUM[Math.floor(R() * 45)]).join("");
  const q = Q.encode(t, { ecl: "M" }); assert.strictEqual(q.mode, "alnum"); assert.ok(q.version <= 20, "version " + q.version);
});

test("QR-11 SVG: one dark square per dark module, a quiet zone, colours only from #hex values", () => {
  const q = Q.encode("HELLO WORLD"); const svg = Q.toSvg(q, { border: 4, scale: 3, dark: "red;x" });
  const dark = q.modules.reduce((a, b) => a + b, 0); assert.strictEqual((svg.match(/h1v1h-1z/g) || []).length, dark);
  assert.ok(svg.includes(`viewBox="0 0 ${q.size + 8} ${q.size + 8}"`)); assert.ok(svg.includes('fill="#000000"'), "a bad colour falls back"); assert.ok(!svg.includes("red"));
});

(async () => {
  for (const [name, fn] of queue) { await fn(); passed++; console.log("  ok - " + name); }
  console.log(`qr.test.js: ${passed} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
