/* Vendored from the Trellis app (lib/qr.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
// Generated from app/src/lib/qr.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisQR = (() => {
const ECL = { L: 0, M: 1, Q: 2, H: 3 };
const ECL_FORMAT = [1, 0, 3, 2];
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
const err = ( code, message) => ({ code, message });

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsGenerator(n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= gfMul(g[j], EXP[i]); } g = next; }
  return g.slice(1);
}
function rsRemainder(data, n) {
  const g = rsGenerator(n); const r = new Array(n).fill(0);
  for (let i = 0; i < data.length; i++) { const f = data[i] ^ r[0]; r.shift(); r.push(0); if (f) for (let j = 0; j < n; j++) r[j] ^= gfMul(g[j], f); }
  return r;
}

const sizeOf = ( v) => 17 + 4 * v;
function alignmentPositions(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, size = sizeOf(v);
  const step = v === 32 ? 26 : Math.ceil((size - 13) / (2 * n - 2)) * 2;
  const out = [6]; for (let i = 0, p = size - 7; i < n - 1; i++, p -= step) out.splice(1, 0, p);
  return out;
}
function rawModules(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
}
function codewords(v, e) {
  const total = Math.floor(rawModules(v) / 8), ec = EC_PER_BLOCK[e][v - 1], blocks = BLOCKS[e][v - 1];
  return { total, ec, blocks, data: total - ec * blocks };
}
function formatBits(e, mask) {
  const d = (ECL_FORMAT[e] << 3) | mask; let r = d << 10;
  for (let i = 14; i >= 10; i--) if ((r >>> i) & 1) r ^= 0x537 << (i - 10);
  return ((d << 10) | r) ^ 0x5412;
}
function versionBits(v) {
  let r = v << 12;
  for (let i = 17; i >= 12; i--) if ((r >>> i) & 1) r ^= 0x1f25 << (i - 12);
  return (v << 12) | r;
}

function modeOf(text) { if (/^[0-9]*$/.test(text)) return "numeric"; if ([...text].every(c => ALNUM.includes(c))) return "alnum"; return "byte"; }
function countBits(mode, v) { const k = v < 10 ? 0 : v < 27 ? 1 : 2; return mode === "numeric" ? [10, 12, 14][k] : mode === "alnum" ? [9, 11, 13][k] : [8, 16, 16][k]; }
function segment(text) {
  const mode = modeOf(text); const bits = ([]);
  const put = ( val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  let count;
  if (mode === "numeric") { count = text.length; for (let i = 0; i < text.length; i += 3) { const g = text.slice(i, i + 3); put(Number(g), g.length * 3 + 1); } }
  else if (mode === "alnum") { count = text.length; for (let i = 0; i < text.length; i += 2) { const a = ALNUM.indexOf(text[i]); if (i + 1 < text.length) put(a * 45 + ALNUM.indexOf(text[i + 1]), 11); else put(a, 6); } }
  else { const b = new TextEncoder().encode(text); count = b.length; b.forEach(x => put(x, 8)); }
  return { mode, count, bits };
}
const capacity = ( v, e) => codewords(v, e).data * 8;

function emptySymbol(v) {
  const size = sizeOf(v); const m = new Uint8Array(size * size), fn = new Uint8Array(size * size);
  const set = ( r, c, dark) => { m[r * size + c] = dark ? 1 : 0; fn[r * size + c] = 1; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc; if (r < 0 || c < 0 || r >= size || c >= size) continue;
      const ring = Math.max(Math.abs(dr - 3), Math.abs(dc - 3)); set(r, c, ring !== 2 && ring !== 4 ? 1 : 0);
    }
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0 ? 1 : 0); set(i, 6, i % 2 === 0 ? 1 : 0); }
  const al = alignmentPositions(v);
  for (const r of al) for (const c of al) {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0);
  }
  for (let i = 0; i < 9; i++) { if (!fn[8 * size + i]) set(8, i, 0); if (!fn[i * size + 8]) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, 0); set(size - 1 - i, 8, 0); }
  set(size - 8, 8, 1);
  if (v >= 7) { const vb = versionBits(v); for (let i = 0; i < 18; i++) { const bit = (vb >>> i) & 1, a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, bit); set(b, a, bit); } }
  return { size, m, fn };
}
function formatCells(size, i) {
  const first = i < 6 ? [i, 8] : i === 6 ? [7, 8] : i === 7 ? [8, 8] : i === 8 ? [8, 7] : [8, 14 - i];
  const second = i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8];
  return [first, second];
}
function writeFormat(size, m, bits) { for (let i = 0; i < 15; i++) { const b = (bits >>> i) & 1; for (const [r, c] of formatCells(size, i)) m[r * size + c] = b; } }
function dataCells(size, fn) {
 const out = [];
  for (let right = size - 1, k = 0; right >= 1; right -= 2, k++) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let t = 0; t < size; t++) { const r = up ? size - 1 - t : t; for (const c of [right, right - 1]) if (!fn[r * size + c]) out.push(r * size + c); }
  }
  return out;
}
const MASKS = [
  ( r, c) => (r + c) % 2 === 0,
  ( r) => r % 2 === 0,
  ( r, c) => c % 3 === 0,
  ( r, c) => (r + c) % 3 === 0,
  ( r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  ( r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  ( r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  ( r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];
function applyMask(size, m, fn, k) { for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fn[r * size + c] && MASKS[k](r, c)) m[r * size + c] ^= 1; }
function penalty(size, m) {
  let p = 0; const at = ( r, c) => m[r * size + c];
  const lines = ( rows) => {
    for (let a = 0; a < size; a++) {
      let run = 0, last = -1; const line = [];
      for (let b = 0; b < size; b++) { const x = rows ? at(a, b) : at(b, a); line.push(x); if (x === last) run++; else { if (run >= 5) p += run - 2; run = 1; last = x; } }
      if (run >= 5) p += run - 2;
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

function build(text, o = {}) {
  text = String(text);
  const e = ECL[ (o.ecl || "M")]; if (e === undefined) throw err("qr_ecl", "Unknown error correction level.");
  const seg = segment(text);
  let v = Math.max(1, o.minVersion || 1); const maxV = Math.min(40, o.maxVersion || 40);
  for (; v <= maxV; v++) { const cb = countBits(seg.mode, v); if (seg.count < 2 ** cb && 4 + cb + seg.bits.length <= capacity(v, e)) break; }
  if (v > maxV) throw err("qr_too_long", "The text is too long for a QR code.");
  const cw = codewords(v, e), cap = cw.data * 8;
 const bits = [];
  const put = ( val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(MODE[ (seg.mode)], 4); put(seg.count, countBits(seg.mode, v)); seg.bits.forEach(b => bits.push(b));
  put(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) { let x = 0; for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; data.push(x); }
  for (let pad = 0; data.length < cw.data; pad ^= 1) data.push(pad ? 0x11 : 0xec);
  const shortLen = Math.floor(cw.data / cw.blocks), longCount = cw.data % cw.blocks; const blocks = []; let off = 0;
  for (let b = 0; b < cw.blocks; b++) { const len = shortLen + (b >= cw.blocks - longCount ? 1 : 0); const d = data.slice(off, off + len); off += len; blocks.push({ d, ec: rsRemainder(d, cw.ec) }); }
  const seq = [];
  for (let i = 0; i <= shortLen; i++) for (const b of blocks) if (i < b.d.length) seq.push(b.d[i]);
  for (let i = 0; i < cw.ec; i++) for (const b of blocks) seq.push(b.ec[i]);
  return { version: v, e, mode: seg.mode, data, blocks, seq };
}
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

function toSvg(q, o = {}) {
  const bd = o.border == null ? 4 : o.border, sc = o.scale || 4, n = q.size + 2 * bd;
  let d = "";
  for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.modules[r * q.size + c]) d += "M" + (c + bd) + " " + (r + bd) + "h1v1h-1z";
  const col = ( x, dflt) => (typeof x === "string" && /^#[0-9a-fA-F]{3,8}$/.test(x) ? x : dflt);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * sc}" height="${n * sc}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${col(o.light, "#ffffff")}"/><path d="${d}" fill="${col(o.dark, "#000000")}"/></svg>`;
}

function decode(q) {
  const size = q && q.size; if (!Number.isInteger(size) || size < 21 || size > 177 || (size - 17) % 4 || !q.modules || q.modules.length !== size * size) throw err("qr_size", "Not a QR module matrix.");
  const v = (size - 17) / 4; const m = Uint8Array.from(q.modules, x => (x ? 1 : 0));
  const read = ( which) => { let x = 0; for (let i = 0; i < 15; i++) { const [r, c] = formatCells(size, i)[which]; x |= m[r * size + c] << i; } return x; };
  let fmt = (null);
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
  const shortLen = Math.floor(cw.data / cw.blocks), longCount = cw.data % cw.blocks;
  const lens = []; for (let b = 0; b < cw.blocks; b++) lens.push(shortLen + (b >= cw.blocks - longCount ? 1 : 0));
  const blocks = lens.map(() => ([])); let p = 0;
  for (let i = 0; i <= shortLen; i++) for (let b = 0; b < cw.blocks; b++) if (i < lens[b]) blocks[b].push(seq[p++]);
  const ecs = lens.map(() => ([]));
  for (let i = 0; i < cw.ec; i++) for (let b = 0; b < cw.blocks; b++) ecs[b].push(seq[p++]);
  const data = ([]);
  for (let b = 0; b < cw.blocks; b++) {
    const all = blocks[b].concat(ecs[b]);
    for (let i = 0; i < cw.ec; i++) { let s = 0; for (const x of all) s = gfMul(s, EXP[i]) ^ x; if (s) throw err("qr_damaged", "The QR code is damaged (a Reed–Solomon check failed)."); }
    data.push(...blocks[b]);
  }
  let bi = 0; const take = ( n) => { let x = 0; for (let i = 0; i < n; i++, bi++) x = (x << 1) | ((data[bi >> 3] >>> (7 - (bi & 7))) & 1); return x; };
  const mi = take(4); const mode = mi === 1 ? "numeric" : mi === 2 ? "alnum" : mi === 4 ? "byte" : null;
  if (!mode) throw err("qr_mode", "This QR code uses a mode Trellis does not read.");
  const count = take(countBits(mode, v)); let text = "";
  if (count * (mode === "byte" ? 8 : mode === "alnum" ? 5.5 : 3.33) > cw.data * 8) throw err("qr_damaged", "The QR code's length field is wrong.");
  if (mode === "numeric") { for (let left = count; left > 0; left -= 3) { const n = Math.min(3, left); text += String(take(n * 3 + 1)).padStart(n, "0"); } }
  else if (mode === "alnum") { for (let left = count; left > 0; left -= 2) { if (left >= 2) { const x = take(11); text += ALNUM[Math.floor(x / 45)] + ALNUM[x % 45]; } else text += ALNUM[take(6)]; } }
  else { const b = new Uint8Array(count); for (let i = 0; i < count; i++) b[i] = take(8); text = new TextDecoder().decode(b); }
  return { text, version: v, ecl: "LMQH"[fmt.e], mask: fmt.k, mode };
}

const dataCellCount = v => { const b = emptySymbol(v); return dataCells(b.size, b.fn).length; };

return { encode, decode, toSvg, build, dataCellCount, gfMul, rsGenerator, rsRemainder, formatBits, versionBits, capacity, codewords, alignmentPositions, rawModules, ALNUM, segment };
})();
if (typeof module === "object" && module) module.exports = TrellisQR;
