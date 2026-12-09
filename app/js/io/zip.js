// @ts-check
/* Trellis ZIP reader for imports (Todoist, TickTick, DGT GTD and OmniFocus backups).
 * Reads the central directory, then inflates each entry with DecompressionStream("deflate-raw") where the browser has
 * it, else with the small pure-JS inflate below (RFC 1951: stored, fixed and dynamic Huffman blocks). No libraries.
 *   Zip.entries(bytes)                 → [{name, method, size, csize, offset}]   (sync, throws on a bad archive)
 *   Zip.inflateRaw(bytes)              → Uint8Array                              (sync, pure JS)
 *   Zip.read(bytesOrBlob)              → Promise<[{name, data: Uint8Array}]>     (files only, no directories)
 *   Zip.textFiles(fileOrBytes, re)     → Promise<[{name, text}]>                 (entries whose name matches re)
 *   Zip.isZip(bytes)                   → bool (starts with PK\x03\x04)
 * Global Zip (also Zip.normPath, decodePath, safeName, crc32 and write: CONTRACT.md section 5 "Shared helpers"); loads at
 * start-up and is required in Node. Tests: test/zip.test.js, test/helpers.test.js, test/io-extra.test.js, test/wave11-sec.test.js. */
"use strict";
const Zip = (() => {
  /* ---------- inflate (raw deflate) ---------- */
  const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  /** Canonical Huffman table from code lengths: {count[len], symbol[] sorted by code}. */
  function table(lengths) {
    const count = new Uint16Array(16), offs = new Uint16Array(16), symbol = new Uint16Array(lengths.length);
    for (const l of lengths) count[l]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    lengths.forEach((l, s) => { if (l) symbol[offs[l]++] = s; });
    return { count, symbol };
  }
  let FIXED = null;
  /** The fixed Huffman tables of DEFLATE, built once. */
  function fixedTables() {
    if (FIXED) return FIXED;
    const l = new Array(288); for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
    FIXED = { lit: table(l), dist: table(new Array(30).fill(5)) };
    return FIXED;
  }
  /** Inflate raw DEFLATE data in JavaScript, stopping at cap bytes (zip-bomb guard). → Uint8Array */
  function inflateRaw(src, cap = Infinity) {
    src = src instanceof Uint8Array ? src : new Uint8Array(src);
    let pos = 0, bit = 0, out = new Uint8Array(Math.max(1024, Math.min(src.length * 4, cap === Infinity ? src.length * 4 : cap + 1))), n = 0;
    const need = k => { if (n + k > cap) throw Object.assign(new Error("A file in the ZIP archive unpacks to more than Trellis reads at once."), { code: "zip_limit" }); if (n + k > out.length) { let sz = out.length * 2; while (sz < n + k) sz *= 2; const o = new Uint8Array(sz); o.set(out.subarray(0, n)); out = o; } };
    const bits = k => { let v = 0; for (let i = 0; i < k; i++) { if (pos >= src.length) throw new Error("ZIP data ended early"); v |= ((src[pos] >> bit) & 1) << i; if (++bit === 8) { bit = 0; pos++; } } return v; };
    const decode = h => { let code = 0, first = 0, index = 0; for (let len = 1; len < 16; len++) { code |= bits(1); const c = h.count[len]; if (code - c < first) return h.symbol[index + (code - first)]; index += c; first = (first + c) << 1; code <<= 1; } throw new Error("Bad deflate code"); };
    let last = 0;
    while (!last) {
      last = bits(1); const type = bits(2);
      if (type === 0) {
        if (bit) { bit = 0; pos++; }
        if (pos + 4 > src.length) throw new Error("ZIP data ended early");
        const len = src[pos] | (src[pos + 1] << 8); pos += 4;
        if (pos + len > src.length) throw new Error("ZIP data ended early");
        need(len); out.set(src.subarray(pos, pos + len), n); n += len; pos += len;
        continue;
      }
      let lit, dist;
      if (type === 1) ({ lit, dist } = fixedTables());
      else if (type === 2) {
        const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
        const cl = new Array(19).fill(0); for (let i = 0; i < hclen; i++) cl[CLORDER[i]] = bits(3);
        const clt = table(cl); const lens = [];
        while (lens.length < hlit + hdist) {
          const sym = decode(clt);
          if (sym < 16) lens.push(sym);
          else if (sym === 16) { if (!lens.length) throw new Error("Bad deflate lengths"); const p = lens[lens.length - 1]; for (let r = 3 + bits(2); r > 0; r--) lens.push(p); }
          else if (sym === 17) for (let r = 3 + bits(3); r > 0; r--) lens.push(0);
          else for (let r = 11 + bits(7); r > 0; r--) lens.push(0);
        }
        lit = table(lens.slice(0, hlit)); dist = table(lens.slice(hlit, hlit + hdist));
      } else throw new Error("Bad deflate block");
      for (;;) {
        const sym = decode(lit);
        if (sym < 256) { need(1); out[n++] = sym; }
        else if (sym === 256) break;
        else {
          const li = sym - 257; if (li >= 29) throw new Error("Bad deflate length");
          const len = LBASE[li] + bits(LEXT[li]); const di = decode(dist); if (di >= 30) throw new Error("Bad deflate distance");
          const d = DBASE[di] + bits(DEXT[di]); if (d > n) throw new Error("Bad deflate distance");
          need(len); for (let i = 0; i < len; i++) { out[n] = out[n - d]; n++; }
        }
      }
    }
    return out.slice(0, n);
  }

  /* ---------- archive ---------- */
  const u16 = (b, i) => b[i] | (b[i + 1] << 8);
  const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  const isZip = b => !!b && b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
  const utf8 = b => (typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : { decode: x => Buffer.from(x).toString("utf8") }).decode(b);
  /** The archive's entries from its central directory {name, offset, method, size, csize}. Throws on a damaged archive. */
  function entries(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("That file isn't a ZIP archive, or it's damaged.");
    const count = u16(b, e + 10); let p = u32(b, e + 16); const out = [];
    for (let k = 0; k < count; k++) {
      if (u32(b, p) !== 0x02014b50) throw new Error("The ZIP archive's directory is damaged.");
      const method = u16(b, p + 10), flags = u16(b, p + 8), csize = u32(b, p + 20), size = u32(b, p + 24), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), offset = u32(b, p + 42);
      const name = utf8(b.subarray(p + 46, p + 46 + nl));
      if (flags & 1) throw new Error("Encrypted ZIP archives aren't supported. Export it again without a password.");
      if (!/\/$/.test(name)) out.push({ name, method, size, csize, offset });
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  /** An entry's raw (still compressed) bytes, after its local header. */
  function rawOf(b, en) { const p = en.offset; if (u32(b, p) !== 0x04034b50) throw new Error("The ZIP archive is damaged."); const start = p + 30 + u16(b, p + 26) + u16(b, p + 28); return b.subarray(start, start + en.csize); }
  /* Zip-bomb and entry-count caps (wave 11 security pass): read(src, {maxEntries, maxTotal, maxEntry, maxRatio}). Sizes are
     checked against the directory first and enforced again while inflating (a directory can lie). The defaults fit what a
     browser tab or a phone's webview can hold (red-team NAT-02: 512 MB / 1 GB let a ~1 MB file force a gigabyte of memory):
     100 MB per file, 200 MB in all, and no file over 1 MB may unpack to more than maxRatio times its packed size. */
  const LIMITS = { maxEntries: 20000, maxTotal: 200 * 1024 * 1024, maxEntry: 100 * 1024 * 1024, maxRatio: 200 };
  const RATIO_FREE = 1024 * 1024; // small files may compress better than maxRatio (a run of blank lines, say)
  const bomb = msg => Object.assign(new Error(msg), { code: "zip_limit" });
  /** Inflate with DecompressionStream where there is one (capped), else inflateRaw. */
  async function inflateAsync(raw, cap = Infinity) {
    if (typeof DecompressionStream === "function" && typeof Blob !== "undefined" && typeof Response !== "undefined") {
      let s;
      try { s = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")); } catch (e) { s = null; }
      if (s) {
        try {
          const rd = s.getReader(); const parts = []; let n = 0;
          for (;;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > cap) { try { rd.cancel(); } catch (x) { /* closed */ } throw bomb("A file in the ZIP archive unpacks to more than Trellis reads at once."); } parts.push(value); }
          const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
        } catch (e) { if (e && e.code === "zip_limit") throw e; /* fall back to the JS inflate */ }
      }
    }
    return inflateRaw(raw, cap);
  }
  /** Bytes of a Uint8Array, ArrayBuffer or Blob / File. → Promise<Uint8Array> */
  async function toBytes(x) { if (x instanceof Uint8Array) return x; if (x instanceof ArrayBuffer) return new Uint8Array(x); if (x && x.arrayBuffer) return new Uint8Array(await x.arrayBuffer()); return new Uint8Array(await new Response(x).arrayBuffer()); }
  /** Read a ZIP: every file entry inflated (limits on count, size and ratio), text decoded where asked. → Promise of the entries */
  async function read(src, opts = {}) {
    const lim = Object.assign({}, LIMITS, opts);
    const b = await toBytes(src); const out = [];
    const list = entries(b);
    if (list.length > lim.maxEntries) throw bomb(`The ZIP archive has more than ${lim.maxEntries} files.`);
    let total = 0;
    const ratioCap = en => (lim.maxRatio > 0 ? Math.max(RATIO_FREE, en.csize * lim.maxRatio) : Infinity);
    for (const en of list) {
      if (en.size > lim.maxEntry || total + en.size > lim.maxTotal) throw bomb("The ZIP archive unpacks to more than Trellis reads at once.");
      if (en.size > ratioCap(en)) throw bomb("A file in the ZIP archive is packed suspiciously tightly (a ZIP bomb?), so Trellis doesn't unpack it.");
      const raw = rawOf(b, en);
      const cap = Math.min(lim.maxEntry, lim.maxTotal - total, ratioCap(en));
      let data;
      if (en.method === 0) { if (raw.length > cap) throw bomb("The ZIP archive unpacks to more than Trellis reads at once."); data = raw.slice(); }
      else if (en.method === 8) data = await inflateAsync(raw, cap);
      else throw new Error(`“${en.name}” uses a ZIP compression method Trellis can't read.`);
      total += data.length; out.push({ name: en.name, data });
    }
    return out;
  }
  /** Text entries of a ZIP (default: CSV, JSON and text files; skips macOS resource forks). */
  async function textFiles(src, re = /\.(csv|json|txt|tsv)$/i, opts) {
    const files = await read(src, opts);
    // the inbound boundary (lib/inbound.js): an entry whose name is not plain text or whose text holds a NUL (binary) is left out
    // @ts-ignore: a page global (lib/inbound.js loads first), required in Node
    const IN = /** @type {any} */ ((typeof TrellisInbound === "object" && TrellisInbound) || require("../../lib/inbound.js"));
    return files.filter(f => re.test(f.name) && !/(^|\/)__MACOSX\//.test(f.name) && !/(^|\/)\._/.test(f.name))
      .map(f => ({ name: f.name.split("/").pop(), path: f.name, text: utf8(f.data).replace(/^﻿/, "") }))
      .filter(f => IN.text(f.path, { max: 1024 }) !== null && IN.accept("import.zip", f.text, { type: "text", max: 256 * 1048576, controls: "nul" }) !== undefined);
  }
  /* ---------- writer (stored entries; small exports such as TaskNotes) ---------- */
  let CRC = null;
  /** CRC-32 of bytes (the table is built once). Zip.crc32 */
  const crc32 = b => { if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = s => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s) : new Uint8Array(Buffer.from(s, "utf8")));
  /** files: [{name, data: string|Uint8Array}] → Uint8Array of a ZIP archive (no compression, UTF-8 names). */
  function write(files) {
    const parts = [], central = []; let off = 0;
    const u16b = v => [v & 255, (v >> 8) & 255], u32b = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const name = enc(String(f.name).replace(/\\/g, "/").split("/").map(x => (/^\.+$/.test(x) ? "_" : x)).join("/").replace(/^\/+/, "")), /* R19-10 */ data = typeof f.data === "string" ? enc(f.data) : f.data, crc = crc32(data);
      const head = [...u16b(20), ...u16b(0x800), ...u16b(0), ...u16b(0), ...u16b(0x21), ...u32b(crc), ...u32b(data.length), ...u32b(data.length), ...u16b(name.length), ...u16b(0)];
      parts.push(new Uint8Array([0x50, 0x4b, 3, 4, ...head]), name, data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16b(20), ...head, ...u16b(0), ...u16b(0), ...u16b(0), ...u32b(0), ...u32b(off)]), name);
      off += 30 + name.length + data.length;
    }
    const cdLen = central.reduce((n, x) => n + x.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16b(files.length), ...u16b(files.length), ...u32b(cdLen), ...u32b(off), 0, 0]);
    const all = parts.concat(central, [end]); const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0)); let p = 0;
    for (const x of all) { out.set(x, p); p += x.length; }
    return out;
  }
  /* ---------- shared path and name helpers (CONTRACT.md section 5 "Shared helpers"; test/helpers.test.js HLP-09) ---------- */
  /** An archive path with "." and empty segments dropped and ".." resolved (never above the root). @param {string} p */
  const normPath = p => { /** @type {string[]} */ const out = []; String(p).split("/").forEach(x => { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); }); return out.join("/"); };
  /** decodeURIComponent, or the text unchanged when it is not valid percent-encoding. @param {string} s */
  const decodePath = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  /** A file name without path separators, reserved or control characters, at most max characters; fb when nothing is left.
   *  @param {string} s @param {string} [fb] @param {number} [max] */
  const safeName = (s, fb = "file", max = 80) => String(s || fb).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || fb;
  return { entries, inflateRaw, read, textFiles, isZip, write, LIMITS, crc32, normPath, decodePath, safeName };
})();
if (typeof module !== "undefined") module.exports = Zip;
