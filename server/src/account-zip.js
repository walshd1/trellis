"use strict";
/**
 * The ZIP writer of the self-service account export (src/account-gdpr.js through src/account-util.js zipWriter) and the
 * reader the tests and the operator CLI's self-check use. Stored entries (no compression), UTF-8 names, written as a
 * stream with back-pressure; files are read from an open handle in two passes (CRC-32, then the bytes), so a file of any
 * size never sits in memory and an atomic rename while the export runs does not tear an entry. Node built-ins only.
 *
 * ZIP64 (PKWARE APPNOTE 6.3.x §4.3.9, §4.4.x, §4.5.3): an entry of 4 GiB or more, or starting at or past 4 GiB, gets the
 * ZIP64 extra field (sizes) in its local header and central record; an entry starting at or past 4 GiB also carries its
 * offset there. (Sizes for every entry past 4 GiB, though the format would allow the offset alone: Info-ZIP UnZip 6.0 reads
 * an offset-only field as a size when the entry before was exactly 4 GiB - 1 bytes, and then cannot extract it; found by
 * the fuzz target scripts/fuzz/targets/account-zip.js.) And when the archive has
 * 65535 or more entries, or its central directory starts or ends past 4 GiB, the ZIP64 end of central directory record
 * and its locator precede the classic end record, whose fields then hold their "see ZIP64" maximum values. Archives that
 * need none of this stay plain ZIP (version 2.0). {zip64: "force"} writes every ZIP64 structure for every entry (tests).
 * Tests: test/p-accounts.test.js, test/p-accounts-zip64.test.js.
 */
const fsp = require("node:fs/promises");
const zlib = require("node:zlib");

const U16 = 0xffff, U32 = 0xffffffff;
const ENTRIES_MAX = 1000000;
const CHUNK = 1024 * 1024;

const DOS_MIN = Date.UTC(1980, 0, 1), DOS_MAX = Date.UTC(2107, 11, 31, 23, 59, 58);
/** The DOS date and time fields of a Date (UTC; the format has no zone and two-second steps). The format covers 1980-2107:
 * a time outside it (a file dated in the far future, an invalid Date) is clamped to the nearest end, or 1980 when invalid;
 * a year past 2107 once overflowed the 16-bit field and threw a RangeError mid-export (fuzz target account-zip). */
const dosTime = when => { const ms = +when; return dosFields(new Date(Number.isFinite(ms) ? Math.min(DOS_MAX, Math.max(DOS_MIN, ms)) : DOS_MIN)); };
/** The DOS time and date fields of a Date already inside the DOS range. */
const dosFields = d => ({ time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2), date: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() });
/** A ZIP64 extended-information extra field (header id 0x0001) holding the given 64-bit values in order. */
function zip64Extra(values) {
  const b = Buffer.alloc(4 + 8 * values.length);
  b.writeUInt16LE(0x0001, 0); b.writeUInt16LE(8 * values.length, 2);
  values.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), 4 + 8 * i));
  return b;
}
/** The bytes [0, size) of an open file handle, as fresh buffers of at most 1 MiB (each is handed to the stream as it is). */
async function* readRange(fh, size) {
  let pos = 0;
  while (pos < size) {
    const buf = Buffer.allocUnsafe(Math.min(CHUNK, size - pos));
    const { bytesRead } = await fh.read(buf, 0, buf.length, pos);
    if (!bytesRead) throw new Error("a file shrank while it was exported");
    pos += bytesRead; yield bytesRead === buf.length ? buf : buf.subarray(0, bytesRead);
  }
}

/**
 * A ZIP writer onto the writable stream out → {add(name, data, when), addFile(name, path, when), addChunks(name, size,
 * crc, chunks, when), finish(), count}. add takes a Buffer or a string; addFile streams a file (false when it is gone);
 * addChunks writes size bytes from an (async) iterable of Buffers whose CRC-32 the caller already knows. Names are
 * forward-slash paths (a leading slash is dropped). opts.zip64: "auto" (default: only where needed) or "force".
 */
function zipWriter(out, { zip64 = "auto" } = {}) {
  const force = zip64 === "force";
  const central = []; let offset = 0;
  // each wait for "drain" takes its "error" listener off again (the other way round too): a stream that pushes back on every
  // write once gathered one "error" listener per chunk of a large export (fuzz target account-zip)
  const write = buf => new Promise((resolve, reject) => {
    offset += buf.length;
    if (out.write(buf)) return resolve();
    const done = () => { out.removeListener("error", fail); resolve(); };
    const fail = e => { out.removeListener("drain", done); reject(e); };
    out.once("drain", done); out.once("error", fail);
  });

  /** One stored entry: the local header (with ZIP64 sizes when needed), then exactly size bytes from chunks. */
  async function addChunks(name, size, crc, chunks, when = new Date()) {
    if (central.length >= ENTRIES_MAX) throw new Error("too many files for one export");
    if (!Number.isSafeInteger(size) || size < 0) throw new Error("bad entry size");
    const nameBuf = Buffer.from(String(name).replace(/^\/+/, ""), "utf8");
    if (nameBuf.length > U16) throw new Error("file name too long");
    const big = force || size >= U32 || offset >= U32;
    const extra = big ? zip64Extra([size, size]) : Buffer.alloc(0);
    const { time, date } = dosTime(when);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(big ? 45 : 20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc >>> 0, 14);
    h.writeUInt32LE(big ? U32 : size, 18); h.writeUInt32LE(big ? U32 : size, 22);
    h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(extra.length, 28);
    central.push({ nameBuf, crc: crc >>> 0, size, offset, time, date });
    await write(Buffer.concat([h, nameBuf, extra]));
    let n = 0;
    for await (const c of chunks) { n += c.length; if (n > size) throw new Error("a file grew while it was exported"); await write(c); }
    if (n !== size) throw new Error("a file shrank while it was exported");
  }
  /** An entry from a Buffer or a string. */
  function add(name, data, when = new Date()) {
    const body = Buffer.isBuffer(data) ? data : Buffer.from(String(data), "utf8");
    return addChunks(name, body.length, zlib.crc32(body) >>> 0, body.length ? [body] : [], when);
  }
  /** An entry from the file at path, read twice through one open handle (CRC first) → false when it can't be opened. */
  async function addFile(name, file, when) {
    let fh; try { fh = await fsp.open(file, "r"); } catch (e) { if (e.code === "ENOENT" || e.code === "EISDIR") return false; throw e; }
    try {
      const st = await fh.stat(); if (!st.isFile()) return false;
      let crc = 0; for await (const c of readRange(fh, st.size)) crc = zlib.crc32(c, crc);
      let again = 0;
      const check = async function* () { for await (const c of readRange(fh, st.size)) { again = zlib.crc32(c, again); yield c; } };
      await addChunks(name, st.size, crc >>> 0, check(), when || st.mtime);
      if ((again >>> 0) !== (crc >>> 0)) throw new Error("a file changed while it was exported");
      return true;
    } finally { await fh.close().catch(() => {}); }
  }
  /** The central directory, the ZIP64 end record and locator when needed, and the end record. */
  async function finish() {
    const start = offset; const parts = [];
    for (const e of central) {
      const bigSize = force || e.size >= U32 || e.offset >= U32, bigOff = force || e.offset >= U32;
      const vals = (bigSize ? [e.size, e.size] : []).concat(bigOff ? [e.offset] : []);
      const extra = vals.length ? zip64Extra(vals) : Buffer.alloc(0);
      const ver = vals.length ? 45 : 20;
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(ver, 4); c.writeUInt16LE(ver, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.time, 12); c.writeUInt16LE(e.date, 14); c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(bigSize ? U32 : e.size, 20); c.writeUInt32LE(bigSize ? U32 : e.size, 24);
      c.writeUInt16LE(e.nameBuf.length, 28); c.writeUInt16LE(extra.length, 30); c.writeUInt32LE(bigOff ? U32 : e.offset, 42);
      parts.push(c, e.nameBuf, extra);
    }
    const cd = Buffer.concat(parts); const n = central.length;
    const z64 = force || n >= U16 || start >= U32 || start + cd.length >= U32;
    const tail = [cd];
    if (z64) {
      const rec = Buffer.alloc(56);
      rec.writeUInt32LE(0x06064b50, 0); rec.writeBigUInt64LE(44n, 4); rec.writeUInt16LE(45, 12); rec.writeUInt16LE(45, 14);
      rec.writeBigUInt64LE(BigInt(n), 24); rec.writeBigUInt64LE(BigInt(n), 32); rec.writeBigUInt64LE(BigInt(cd.length), 40); rec.writeBigUInt64LE(BigInt(start), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0); loc.writeBigUInt64LE(BigInt(start + cd.length), 8); loc.writeUInt32LE(1, 16);
      tail.push(rec, loc);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(z64 ? U16 : n, 8); end.writeUInt16LE(z64 ? U16 : n, 10);
    end.writeUInt32LE(z64 ? U32 : cd.length, 12); end.writeUInt32LE(z64 ? U32 : start, 16);
    tail.push(end);
    await write(Buffer.concat(tail));
  }
  return { add, addFile, addChunks, finish, get count() { return central.length; } };
}

/**
 * Read a stored ZIP held in buf (what zipWriter makes, ZIP64 included) through its central directory → [{name, data,
 * crc, offset}]. Throws on a missing end record or a compressed entry. (Tests and the operator CLI's self-check.) The ZIP64
 * locator is only looked for when the end record defers to it (0xFFFF entries): an entry name ending in bytes that look like
 * one once sent the reader to a garbage offset (a RangeError; fuzz target account-zip).
 */
function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - U16); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a ZIP file (no end record)");
  let count = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  if (count === U16 && eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) {
    const z = Number(buf.readBigUInt64LE(eocd - 12));
    if (buf.readUInt32LE(z) !== 0x06064b50) throw new Error("bad ZIP64 end record");
    count = Number(buf.readBigUInt64LE(z + 32)); cdOff = Number(buf.readBigUInt64LE(z + 48));
  }
  const out = []; let p = cdOff;
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad central directory record");
    if (buf.readUInt16LE(p + 10) !== 0) throw new Error("compressed entries are not supported");
    const crc = buf.readUInt32LE(p + 16); let size = buf.readUInt32LE(p + 24), off = buf.readUInt32LE(p + 42);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const name = buf.subarray(p + 46, p + 46 + nl).toString("utf8");
    for (let x = p + 46 + nl; x + 4 <= p + 46 + nl + xl;) {
      const id = buf.readUInt16LE(x), len = buf.readUInt16LE(x + 2);
      if (id === 0x0001) { let q = x + 4; if (size === U32) { size = Number(buf.readBigUInt64LE(q)); q += 16; } if (off === U32) off = Number(buf.readBigUInt64LE(q)); }
      x += 4 + len;
    }
    const s = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    out.push({ name, data: buf.subarray(s, s + size), crc, offset: off });
    p += 46 + nl + xl + cl;
  }
  return out;
}

module.exports = { zipWriter, readZip, ENTRIES_MAX };
