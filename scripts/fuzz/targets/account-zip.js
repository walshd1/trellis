/* Fuzz target "account-zip": the ZIP64 writer of the self-service account export (server/src/account-zip.js zipWriter, used
 * by src/account-gdpr.js) and its own reader (readZip, used by the tests and the operator CLI's self-check). A round-trip
 * property: generated entries are written, then read back by an independent strict reader written here (and, when they are
 * installed, by Info-ZIP `unzip -t` and `zipinfo -1`, and python3's zipfile) and compared with what was written.
 * Inputs {force, many?, entries: [{name, kind: "bytes" | "text" | "big" | "file" | "gone", size, seed, when}]}; generated:
 * names in many scripts and shapes (emoji, combining marks, RTL, NUL, leading slashes, "../", backslashes, 65 536-byte
 * names, bytes that look like ZIP signatures), dates across and outside the DOS range (before 1980, after 2107, invalid),
 * empty and random data, entries whose declared size is near or past 4 GiB (U32 - 1, U32, U32 + 1, 5 GiB) streamed as
 * shared all-zero chunks that the sink only counts (so nothing of that size is held or written), entries after them (offsets
 * past 4 GiB), 65 534 - 65 536 entries, files read from disk, and a sink that applies back-pressure at random.
 * Also: the writer keeps at most one "error" listener on the stream at a time and leaves none behind.
 * Properties: the writer only refuses with its own Error ("file name too long"); the archive is exactly local headers and
 * data back to back, then the central directory, then (only when needed, or when forced) the ZIP64 end record and locator,
 * then the end record; every header field agrees between the local header and the central record; ZIP64 extra fields
 * appear exactly where a field holds its 0xFFFF / 0xFFFFFFFF marker and hold the real values; names are UTF-8 (flag bit 11)
 * and equal the names given (leading slashes dropped); DOS dates are valid and match the given time (clamped to the DOS range);
 * CRC-32 (computed here, table-driven) and data match; readZip agrees; unzip / zipinfo / zipfile agree when present.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { spawnSync } = require("node:child_process");
const { zipWriter, readZip } = require("../../../server/src/account-zip.js");
const { Rng } = require("../lib/rng.js");
const { assert } = require("../lib/check.js");

const U16 = 0xffff, U32 = 0xffffffff, MiB = 1024 * 1024, GiB = 1024 * MiB;
const ZERO = Buffer.alloc(MiB); // every "big" entry streams this buffer (or a view of it); the sink only counts those bytes
const has = cmd => { try { return spawnSync(cmd[0], cmd.slice(1), { encoding: "utf8" }).status === 0; } catch (e) { return false; } };
let TOOLS = null;
/** The outside readers installed on this machine (checked once). */
const tools = () => (TOOLS = TOOLS || { unzip: has(["unzip", "-v"]), zipinfo: has(["zipinfo", "-h"]), python: has(["python3", "-c", "import zipfile"]) });

/* ---------- an independent CRC-32 (IEEE, table-driven; not zlib's) ---------- */
const CRC_T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
/** CRC-32 of bytes. */
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/* ---------- a sink that records what was written; the shared zero chunks are only counted ---------- */
/** A writable stand-in: write(buf) records real bytes as segments and ZERO views as holes; back-pressure at random. */
function sink(rng) {
  const ev = new EventEmitter(), segs = []; let pos = 0;
  const out = Object.assign(ev, {
    most: 0,
    write(buf) {
      out.most = Math.max(out.most, ev.listenerCount("error"));
      const fake = buf.buffer === ZERO.buffer;
      segs.push({ off: pos, len: buf.length, buf: fake ? null : Buffer.from(buf) }); pos += buf.length;
      if (rng.chance(0.05)) { setImmediate(() => ev.emit("drain")); return false; }
      return true;
    },
    segs,
  });
  return Object.defineProperty(out, "pos", { get: () => pos }); // a getter (Object.assign would copy its first value)
}
/** A random-access view of the recorded bytes: size and read(off, len) (holes read as zeros). */
function source(segs) {
  const size = segs.length ? segs[segs.length - 1].off + segs[segs.length - 1].len : 0;
  const find = off => { let lo = 0, hi = segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].off <= off) lo = m; else hi = m - 1; } return lo; };
  return {
    size,
    read(off, len) {
      assert(Number.isSafeInteger(off) && off >= 0 && off + len <= size, `a read at ${off} (+${len}) is outside the ${size}-byte archive`);
      const out = Buffer.alloc(len); let at = 0;
      for (let i = find(off); at < len && i < segs.length; i++) {
        const s = segs[i], from = off + at - s.off, n = Math.min(s.len - from, len - at);
        if (n <= 0) continue;
        if (s.buf) s.buf.copy(out, at, from, from + n);
        at += n;
      }
      return out;
    },
  };
}

/* ---------- the strict reader ---------- */
/** The ZIP64 extra field values in an extra block (exactly the given count of 8-byte values), or null when absent; other ids skipped. */
function z64Values(extra, count, where) {
  let vals = null;
  for (let x = 0; x < extra.length;) {
    assert(x + 4 <= extra.length, `${where}: an extra field header runs past the extra block`);
    const id = extra.readUInt16LE(x), len = extra.readUInt16LE(x + 2);
    assert(x + 4 + len <= extra.length, `${where}: an extra field runs past the extra block`);
    if (id === 0x0001) {
      assert(vals === null, `${where}: two ZIP64 extra fields`);
      assert(len === 8 * count, `${where}: the ZIP64 extra field holds ${len / 8} values, the markers ask for ${count}`);
      vals = []; for (let k = 0; k < count; k++) vals.push(Number(extra.readBigUInt64LE(x + 4 + 8 * k)));
    }
    x += 4 + len;
  }
  return vals;
}
/** Read an archive through src with every structure checked → {entries: [{name, nameBuf, crc, size, dataOff, time, date, z64Size, z64Off}], z64}. */
function strictRead(src) {
  const S = src.size;
  assert(S >= 22, "an archive holds at least its end record");
  const eocd = src.read(S - 22, 22);
  assert(eocd.readUInt32LE(0) === 0x06054b50, "the archive ends with the end record (no comment is written)");
  assert(eocd.readUInt16LE(4) === 0 && eocd.readUInt16LE(6) === 0 && eocd.readUInt16LE(20) === 0, "one disk, no comment");
  let n = eocd.readUInt16LE(10), cdSize = eocd.readUInt32LE(12), cdOff = eocd.readUInt32LE(16);
  assert(eocd.readUInt16LE(8) === n, "entries on this disk = entries in all");
  const markers = n === U16 && cdSize === U32 && cdOff === U32;
  const z64 = markers;
  let end = S - 22;
  if (z64) {
    assert(S >= 22 + 20 + 56, "room for the ZIP64 end record and locator");
    const loc = src.read(S - 42, 20);
    assert(loc.readUInt32LE(0) === 0x07064b50, "the ZIP64 locator precedes the end record");
    assert(loc.readUInt32LE(4) === 0 && loc.readUInt32LE(16) === 1, "the locator names disk 0 of 1");
    const recOff = Number(loc.readBigUInt64LE(8));
    assert(recOff === S - 42 - 56, "the ZIP64 end record ends where the locator starts");
    const rec = src.read(recOff, 56);
    assert(rec.readUInt32LE(0) === 0x06064b50 && rec.readBigUInt64LE(4) === 44n, "a ZIP64 end record of 44 bytes after its size field");
    assert(rec.readUInt16LE(12) === 45 && rec.readUInt16LE(14) === 45 && rec.readUInt32LE(16) === 0 && rec.readUInt32LE(20) === 0, "ZIP64 end record: version 4.5, disk 0");
    assert(rec.readBigUInt64LE(24) === rec.readBigUInt64LE(32), "ZIP64: entries on this disk = entries in all");
    n = Number(rec.readBigUInt64LE(32)); cdSize = Number(rec.readBigUInt64LE(40)); cdOff = Number(rec.readBigUInt64LE(48));
    end = recOff;
  } else {
    assert(n !== U16 && cdSize !== U32 && cdOff !== U32, "either all end-record fields defer to ZIP64 or none does");
  }
  assert(cdOff + cdSize === end, "the central directory ends where the end records start");
  const cd = src.read(cdOff, cdSize), entries = [];
  let p = 0, expectLocal = 0;
  for (let k = 0; k < n; k++) {
    const where = `central record ${k}`;
    assert(p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50, `${where}: signature`);
    const verMade = cd.readUInt16LE(p + 4), ver = cd.readUInt16LE(p + 6), flags = cd.readUInt16LE(p + 8), method = cd.readUInt16LE(p + 10);
    const time = cd.readUInt16LE(p + 12), date = cd.readUInt16LE(p + 14), crc = cd.readUInt32LE(p + 16);
    let csize = cd.readUInt32LE(p + 20), size = cd.readUInt32LE(p + 24);
    const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
    let off = cd.readUInt32LE(p + 42);
    assert(flags === 0x0800 && method === 0, `${where}: stored, UTF-8 names, no other flags`);
    assert(cl === 0 && cd.readUInt16LE(p + 34) === 0, `${where}: no comment, disk 0`);
    assert(p + 46 + nl + xl <= cd.length, `${where}: name and extra fit the directory`);
    const nameBuf = Buffer.from(cd.subarray(p + 46, p + 46 + nl)), extra = cd.subarray(p + 46 + nl, p + 46 + nl + xl);
    const sizeMark = size === U32, offMark = off === U32;
    assert((csize === U32) === sizeMark, `${where}: both sizes or neither defer to ZIP64`);
    const vals = z64Values(extra, (sizeMark ? 2 : 0) + (offMark ? 1 : 0), where);
    assert((vals !== null) === (sizeMark || offMark), `${where}: a ZIP64 extra field exactly when a field holds its marker`);
    if (sizeMark) { size = vals[0]; csize = vals[1]; }
    if (offMark) off = vals[sizeMark ? 2 : 0];
    assert(csize === size, `${where}: stored, so both sizes agree`);
    assert(ver === (vals ? 45 : 20) && verMade === ver, `${where}: version 4.5 with ZIP64 fields, else 2.0`);
    assert(off === expectLocal, `${where}: the local header follows the previous entry's data (at ${expectLocal}, not ${off})`);
    // the local header
    const lh = src.read(off, 30);
    assert(lh.readUInt32LE(0) === 0x04034b50, `${where}: local header signature`);
    const lnl = lh.readUInt16LE(26), lxl = lh.readUInt16LE(28);
    assert(lh.readUInt16LE(6) === flags && lh.readUInt16LE(8) === method && lh.readUInt16LE(10) === time && lh.readUInt16LE(12) === date && lh.readUInt32LE(14) === crc, `${where}: local header fields agree with the central record`);
    assert(lnl === nl && src.read(off + 30, nl).equals(nameBuf), `${where}: the local header carries the same name`);
    const lextra = src.read(off + 30 + nl, lxl), lsize = lh.readUInt32LE(22), lcsize = lh.readUInt32LE(18);
    assert((lsize === U32) === (lcsize === U32), `${where}: local sizes both defer to ZIP64 or neither does`);
    const lvals = z64Values(lextra, lsize === U32 ? 2 : 0, where + " (local)");
    assert((lvals !== null) === (lsize === U32), `${where}: a local ZIP64 extra field (both sizes) exactly when the sizes hold markers`);
    assert(lsize === U32 ? lvals[0] === size && lvals[1] === size : lsize === size && lcsize === size, `${where}: local sizes agree with the central record`);
    assert(lh.readUInt16LE(4) === (lvals ? 45 : 20), `${where}: local version 4.5 with ZIP64 sizes, else 2.0`);
    const dataOff = off + 30 + nl + lxl;
    expectLocal = dataOff + size;
    entries.push({ name: nameBuf.toString("utf8"), nameBuf, crc, size, dataOff, time, date, z64Size: sizeMark, z64Off: offMark, localZ64: lsize === U32 });
    p += 46 + nl + xl;
  }
  assert(p === cd.length, "the central directory holds exactly its records");
  assert(expectLocal === cdOff, "the central directory starts right after the last entry's data");
  return { entries, z64, cdOff, cdEnd: cdOff + cdSize, n };
}

/* ---------- inputs ---------- */
const NAMES = ["a.txt", "dir/sub/ü.bin", "日本語/ファイル.md", "emoji 👨‍👩‍👧‍👦.json", "é́.txt", "‮exe.txt", "zero​width", "/leading/slash", "///three", "../up.txt",
  "back\\slash", "nul\u0000byte", "sp ace ", "PK\u0005\u0006", "PK\u0006\u0007" + "0123456789abcdef", "PK\u0003\u0004PK\u0001\u0002", "x".repeat(300), "�", "tab\tname", "CON", "a/", ""];
const DATES = [Date.UTC(2026, 11, 6, 13, 5, 7), Date.UTC(1980, 0, 1), Date.UTC(1979, 11, 31, 23, 59, 59), Date.UTC(1970, 0, 1), Date.UTC(2107, 11, 31, 23, 59, 58), Date.UTC(2108, 0, 1), Date.UTC(2200, 5, 5), NaN, Date.UTC(2026, 1, 28, 23, 59, 59), -8.64e15, 8.64e15];
const BIG = [U32 - 1, U32, U32 + 1, 5 * GiB];

/** One entry of the small kind: a name from the list (sometimes joined or lengthened), random or text data, a date. */
function smallEntry(rng) {
  let name = rng.pick(NAMES);
  if (rng.chance(0.3)) name = rng.pick(NAMES) + "/" + name;
  if (rng.chance(0.02)) name = rng.pick(["n", "é", "😀"]).repeat(rng.pick([16384, 21846, 32768, 65536])); // around the 65 535-byte limit
  const kind = rng.pick(["bytes", "bytes", "text", "file", "file", "gone"]);
  return { name, kind, size: rng.pick([0, 1, 2, 31, 1000, 4096, 70000]), seed: rng.int(2 ** 31), when: rng.pick(DATES) };
}
/** The bytes of a small entry from its seed. */
function dataOf(e) {
  const r = Rng(e.seed >>> 0), b = Buffer.alloc(e.size);
  if (e.kind === "text") b.write("héllo, wörld ✓ ".repeat(Math.ceil(e.size / 18)).slice(0, e.size)); else for (let i = 0; i < b.length; i++) b[i] = r.int(256);
  return b.subarray(0, e.size);
}

/** The DOS fields the writer is expected to give a time (UTC, two-second steps; clamped to 1980-01-01 .. 2107-12-31 23:59:58, 1980 when invalid). */
function expectDos(ms) {
  const lo = Date.UTC(1980, 0, 1), hi = Date.UTC(2107, 11, 31, 23, 59, 58);
  const d = new Date(Number.isFinite(ms) ? Math.min(hi, Math.max(lo, ms)) : lo);
  return { time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2), date: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() };
}
/** Whether DOS date and time fields name a real moment. */
function validDos(date, time) {
  const y = 1980 + (date >> 9), m = (date >> 5) & 15, d = date & 31, h = time >> 11, mi = (time >> 5) & 63, s = (time & 31) * 2;
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() && h < 24 && mi < 60 && s < 60;
}

let TMP = null;
/** A scratch directory for files the writer reads and archives the outside tools check. */
const tmp = () => (TMP = TMP || fs.mkdtempSync(path.join(os.tmpdir(), "trellis-fuzz-zip-")));

/** Write a sparse file with the recorded bytes (holes stay holes) → its path. */
function sparseFile(segs, name) {
  const file = path.join(tmp(), name), fd = fs.openSync(file, "w");
  try { let size = 0; for (const s of segs) { if (s.buf) fs.writeSync(fd, s.buf, 0, s.len, s.off); size = s.off + s.len; } fs.ftruncateSync(fd, size); } finally { fs.closeSync(fd); }
  return file;
}

module.exports = {
  ci: 100,
  timeoutMs: 60000,
  corpus: () => [],
  generate(rng) {
    const r = rng.int(100), force = rng.chance(0.2);
    if (r < 6) { // entries of 4 GiB and more, and entries after them
      const entries = [];
      for (let k = rng.range(1, 2); k > 0; k--) {
        entries.push({ name: rng.pick(NAMES) + ".big", kind: "big", size: rng.pick(BIG), seed: rng.int(2 ** 31), when: rng.pick(DATES) });
        if (rng.chance(0.7)) entries.push(smallEntry(rng));
      }
      return { force, entries };
    }
    if (r < 8) return { force, many: rng.pick([65534, 65535, 65536]), entries: [smallEntry(rng)] };
    return { force, entries: Array.from({ length: rng.range(0, 12) }, () => smallEntry(rng)) };
  },
  async run(x) {
    const rng = Rng((x.entries.length * 7919 + (x.many || 0)) >>> 0), out = sink(rng);
    const z = zipWriter(out, { zip64: x.force ? "force" : "auto" });
    const want = []; // what each written entry should read back as
    let refused = null;
    try {
      for (const [i, e] of x.entries.entries()) {
        const when = new Date(e.when);
        const name = String(e.name), stored = name.replace(/^\/+/, "");
        if (Buffer.byteLength(stored) > U16) { // the writer must refuse the name with its own Error and write nothing
          const before = out.pos;
          let err = null; try { await z.add(name, "x", when); } catch (er) { err = er; }
          assert(err && err.constructor === Error && /file name too long/.test(err.message) && out.pos === before, "a name over 65 535 bytes is refused before anything is written");
          continue;
        }
        if (e.kind === "big") {
          let start = -1;
          const chunks = (async function* () { start = out.pos; for (let left = e.size; left > 0; left -= MiB) yield left >= MiB ? ZERO : ZERO.subarray(0, left); })();
          const crc = e.seed >>> 0; // declared: the writer must copy it, it cannot check it
          await z.addChunks(name, e.size, crc, chunks, when);
          want.push({ i, stored, size: e.size, crc, when: e.when, big: true, start: () => start });
        } else if (e.kind === "file" || e.kind === "gone") {
          const data = dataOf(e), file = path.join(tmp(), "in-" + i);
          if (e.kind === "file") fs.writeFileSync(file, data); else fs.rmSync(file, { force: true });
          const ok = await z.addFile(name, file, when);
          assert(ok === (e.kind === "file"), `addFile answers ${e.kind === "file"} for ${e.kind === "file" ? "a file" : "a missing file"}`);
          if (ok) want.push({ i, stored, size: data.length, crc: crc32(data), data, when: e.when });
        } else {
          const data = dataOf(e);
          await z.add(name, e.kind === "text" ? data.toString("utf8") : data, when);
          const written = e.kind === "text" ? Buffer.from(data.toString("utf8"), "utf8") : data;
          want.push({ i, stored, size: written.length, crc: crc32(written), data: written, when: e.when });
        }
      }
      for (let k = 0; k < (x.many || 0); k++) await z.add("m/" + k, "", new Date(DATES[0]));
      assert(z.count === want.length + (x.many || 0), "count is the number of entries written");
      await z.finish();
    } catch (e) { refused = e; }
    if (refused) throw refused; // only the writer's own plain Error is allowed (engine default); a RangeError is a bug
    assert(out.most <= 1 && out.listenerCount("error") === 0 && out.listenerCount("drain") === 0, `the writer leaves no stream listeners behind (at most ${out.most} "error" listeners at once)`);

    const src = source(out.segs), r = strictRead(src);
    const total = want.length + (x.many || 0);
    assert(r.n === total, `the archive lists ${total} entries, not ${r.n}`);
    const needZ64 = x.force || total >= U16 || r.cdOff >= U32 || r.cdEnd >= U32;
    assert(r.z64 === needZ64, `ZIP64 end records ${needZ64 ? "needed" : "not needed"} (forced ${!!x.force}, ${total} entries, directory at ${r.cdOff})`);
    want.forEach((w, k) => {
      const g = r.entries[k], where = `entry ${k} (${JSON.stringify(w.stored.slice(0, 40))})`;
      assert(g.nameBuf.equals(Buffer.from(w.stored, "utf8")), `${where}: the name reads back as given (leading slashes dropped)`);
      assert(g.size === w.size && g.crc === w.crc, `${where}: size ${g.size} / CRC ${g.crc} read back as ${w.size} / ${w.crc}`);
      const local = g.dataOff - 30 - g.nameBuf.length - (g.localZ64 ? 20 : 0);
      // sizes go to ZIP64 for an entry of 4 GiB or more and for every entry starting past 4 GiB (Info-ZIP UnZip 6.0 misreads an
      // offset-only field after an entry of exactly 4 GiB - 1); the offset only when it needs it
      assert(g.z64Size === (x.force || w.size >= U32 || local >= U32) && g.localZ64 === g.z64Size, `${where}: ZIP64 sizes exactly when needed or forced`);
      assert(g.z64Off === (x.force || local >= U32), `${where}: a ZIP64 offset exactly when needed or forced`);
      assert(validDos(g.date, g.time), `${where}: a valid DOS date and time (date ${g.date}, time ${g.time})`);
      const ex = expectDos(w.when);
      assert(ex.date === g.date && ex.time === g.time, `${where}: the DOS date and time of the given moment`);
      if (w.big) assert(g.dataOff === w.start(), `${where}: the data starts where the writer streamed it`);
      else assert(src.read(g.dataOff, g.size).equals(w.data), `${where}: the data reads back`);
    });

    const allReal = out.segs.every(s => s.buf);
    if (allReal && src.size < 64 * MiB) {
      const buf = src.read(0, src.size), mine = readZip(buf);
      assert(mine.length === total, "readZip lists every entry");
      want.forEach((w, k) => assert(mine[k].name === w.stored && mine[k].crc === w.crc && mine[k].data.equals(w.data), `readZip reads entry ${k} back`));
    }
    // the outside readers: on small archives every time a tool is there (fast), big ones only listed (CRC of gigabytes is slow)
    const T = tools(), big = !allReal;
    if ((T.unzip || T.zipinfo || T.python) && (big || total <= 2000)) {
      const file = sparseFile(out.segs, "out.zip");
      const plain = want.every(w => /^[\x20-\x7e]*$/.test(w.stored) && !/[\\*?[\]]/.test(w.stored));
      // unzip rewrites backslashes, control characters, doubled slashes and non-ASCII in central names only (then warns of a
      // local / central mismatch), reads an empty name as the next entry's and truncates names past its own limit (zipinfo too,
      // with a warning and status 1): those archives are left to the other readers
      const unzipOk = want.every(w => /^[\x20-\x7e]+$/.test(w.stored) && !/\\|\/\//.test(w.stored) && Buffer.byteLength(w.stored) < 1000);
      if (T.unzip && !big && unzipOk) { const u = spawnSync("unzip", ["-tqq", file], { encoding: "utf8" }); assert(u.status === 0 || (u.status === 1 && !want.length), `unzip -t passes (status ${u.status}): ${(u.stdout + u.stderr).slice(0, 300)}`); }
      if (T.zipinfo && total && (plain || big) && want.every(w => Buffer.byteLength(w.stored) < 1000)) {
        const zi = spawnSync("zipinfo", ["-1", file], { encoding: "latin1", maxBuffer: 64 * MiB });
        assert(zi.status === 0, `zipinfo reads the archive (status ${zi.status}): ${String(zi.stderr).slice(0, 300)}`);
        const lines = zi.stdout.split("\n"); if (lines[lines.length - 1] === "") lines.pop();
        assert(lines.length === total, `zipinfo lists ${total} entries, not ${lines.length}`);
        if (plain) want.forEach((w, k) => w.stored && assert(lines[k] === w.stored, `zipinfo names entry ${k} ${JSON.stringify(lines[k])}, not ${JSON.stringify(w.stored)}`));
      }
      if (T.python && big) {
        const code = "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([[i.file_size,i.CRC,i.header_offset] for i in z.infolist()]))";
        const py = spawnSync("python3", ["-c", code, file], { encoding: "utf8", maxBuffer: 64 * MiB });
        assert(py.status === 0, `python3 zipfile reads the archive: ${String(py.stderr).slice(-300)}`);
        const list = JSON.parse(py.stdout);
        want.forEach((w, k) => assert(list[k][0] === w.size && list[k][1] === w.crc, `zipfile reads entry ${k} as size ${list[k][0]} / CRC ${list[k][1]}`));
      }
      fs.rmSync(file, { force: true });
    }
  },
  teardown() { if (TMP) fs.rmSync(TMP, { recursive: true, force: true }); TMP = null; },
};
