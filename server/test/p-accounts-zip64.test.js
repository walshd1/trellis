"use strict";
/* ZIP64 in the account export's ZIP writer (src/account-zip.js, used by src/account-gdpr.js): forced ZIP64 records, more than
 * 65535 entries, and entries past and larger than 4 GiB. The large case never writes gigabytes: the sink writes headers at
 * their positions in a sparse file and only advances past the (all-zero) entry data, so the file reads back as a real
 * archive of more than 9 GiB that takes a few kilobytes on disk. Listed with this file's own reader of the central
 * directory and, when python3 is installed, with its zipfile module (an independent reader). Test ids PZ-xx. */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawnSync } = require("node:child_process");
const { PassThrough } = require("node:stream");
const { zipWriter, readZip } = require("../src/account-zip");

const GiB = 1024 * 1024 * 1024, U32 = 0xffffffff;
const hasPython = spawnSync("python3", ["-c", "import zipfile"], { encoding: "utf8" }).status === 0;
/** The ZIP bytes of a writer run in memory: fn(z) adds entries. */
async function inMemory(fn, opts) {
  const out = new PassThrough(); const chunks = []; out.on("data", c => chunks.push(c));
  const z = zipWriter(out, opts); await fn(z); await z.finish(); out.end();
  return Buffer.concat(chunks);
}
/** python3's view of a ZIP file: [{name, size, offset}] and the text of the members named in read. */
function pyList(file, read = []) {
  const code = "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({'list':[[i.filename,i.file_size,i.header_offset] for i in z.infolist()],'read':{n:z.read(n).decode() for n in sys.argv[2:]}}))";
  const r = spawnSync("python3", ["-c", code, file, ...read], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

describe("account export ZIP64", () => {
  test("PZ-01 forced ZIP64 records read back (this reader, python3's zipfile) with names, data and CRCs", async () => {
    const buf = await inMemory(async z => { await z.add("a.txt", "hello"); await z.add("dir/ü.bin", Buffer.from([1, 2, 3])); await z.add("empty", ""); }, { zip64: "force" });
    assert.equal(buf.readUInt32LE(buf.length - 22 - 20), 0x07064b50, "the ZIP64 locator precedes the end record");
    assert.equal(buf.readUInt16LE(buf.length - 22 + 10), 0xffff, "the classic end record defers to the ZIP64 one");
    const files = readZip(buf);
    assert.deepEqual(files.map(f => f.name), ["a.txt", "dir/ü.bin", "empty"]);
    assert.equal(files[0].data.toString(), "hello");
    assert.equal(files[1].crc, zlib.crc32(Buffer.from([1, 2, 3])) >>> 0);
    if (hasPython) {
      const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-z64-")), "f.zip"); fs.writeFileSync(f, buf);
      const py = pyList(f, ["a.txt"]);
      assert.deepEqual(py.list.map(x => x[0]), ["a.txt", "dir/ü.bin", "empty"]);
      assert.equal(py.read["a.txt"], "hello");
      fs.rmSync(path.dirname(f), { recursive: true, force: true });
    }
  });

  test("PZ-02 more than 65535 entries switch to the ZIP64 end record (a small archive stays plain ZIP)", async () => {
    const small = await inMemory(async z => { await z.add("x", "1"); });
    assert.notEqual(small.readUInt32LE(small.length - 22 - 20), 0x07064b50, "no ZIP64 where none is needed");
    assert.equal(small.readUInt16LE(4), 20, "version needed 2.0");
    const N = 70000;
    const buf = await inMemory(async z => { for (let i = 0; i < N; i++) await z.add("f/" + i, String(i)); });
    assert.equal(buf.readUInt32LE(buf.length - 22 - 20), 0x07064b50);
    const files = readZip(buf);
    assert.equal(files.length, N);
    assert.equal(files[N - 1].name, "f/" + (N - 1)); assert.equal(files[N - 1].data.toString(), String(N - 1));
    if (hasPython) {
      const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "trellis-z64-")), "n.zip"); fs.writeFileSync(f, buf);
      const py = pyList(f, ["f/69999"]);
      assert.equal(py.list.length, N); assert.equal(py.read["f/69999"], "69999");
      fs.rmSync(path.dirname(f), { recursive: true, force: true });
    }
  });

  test("PZ-03 entries past 4 GiB and an entry of 4.5 GiB: ZIP64 sizes and offsets (a sparse file, no gigabytes written)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-z64-")); const file = path.join(dir, "big.zip");
    const fd = fs.openSync(file, "w");
    const zeros = Buffer.alloc(64 * 1024 * 1024); // handed to the writer again and again; the sink skips it (a hole of zeros)
    let pos = 0;
    const sink = { write(b) { if (b !== zeros) fs.writeSync(fd, b, 0, b.length, pos); pos += b.length; return true; }, once() {} };
    const z = zipWriter(sink);
    const chunksOf = n => (function* () { for (let left = n; left > 0; left -= zeros.length) yield left >= zeros.length ? zeros : zeros.subarray(0, left); })();
    for (let i = 0; i < 5; i++) await z.addChunks(`part${i}.bin`, GiB, 0, chunksOf(GiB)); // CRC 0: listing reads the central directory only
    await z.add("after.txt", "past four GiB");
    await z.addChunks("huge.bin", 4.5 * GiB, 0, chunksOf(4.5 * GiB));
    await z.add("last.txt", "the end");
    await z.finish();
    fs.ftruncateSync(fd, pos); fs.closeSync(fd);
    assert.ok(fs.statSync(file).size > 9 * GiB, "a logical size above 9 GiB");

    // this file's own check: read only the tail (the central directory and the end records) and the small entries' headers
    const tailLen = 4096; const tail = Buffer.alloc(tailLen); const rfd = fs.openSync(file, "r");
    fs.readSync(rfd, tail, 0, tailLen, pos - tailLen);
    const at = n => n - (pos - tailLen); // a file offset → an index into tail
    const eocd = tail.length - 22;
    assert.equal(tail.readUInt32LE(eocd), 0x06054b50);
    assert.equal(tail.readUInt32LE(eocd - 20), 0x07064b50, "ZIP64 locator");
    const z64 = Number(tail.readBigUInt64LE(eocd - 12));
    assert.equal(tail.readUInt32LE(at(z64)), 0x06064b50, "ZIP64 end record");
    const count = Number(tail.readBigUInt64LE(at(z64) + 32)), cdOff = Number(tail.readBigUInt64LE(at(z64) + 48));
    assert.equal(count, 8); assert.ok(cdOff > U32, "the central directory starts past 4 GiB");
    const entries = []; let p = at(cdOff);
    for (let k = 0; k < count; k++) {
      assert.equal(tail.readUInt32LE(p), 0x02014b50);
      let size = tail.readUInt32LE(p + 24), off = tail.readUInt32LE(p + 42);
      const nl = tail.readUInt16LE(p + 28), xl = tail.readUInt16LE(p + 30);
      const name = tail.subarray(p + 46, p + 46 + nl).toString();
      if (xl) { assert.equal(tail.readUInt16LE(p + 46 + nl), 0x0001); let q = p + 46 + nl + 4; if (size === U32) { size = Number(tail.readBigUInt64LE(q)); q += 16; } if (off === U32) off = Number(tail.readBigUInt64LE(q)); }
      entries.push({ name, size, off }); p += 46 + nl + xl;
    }
    assert.deepEqual(entries.map(e => e.name), ["part0.bin", "part1.bin", "part2.bin", "part3.bin", "part4.bin", "after.txt", "huge.bin", "last.txt"]);
    assert.equal(entries[6].size, 4.5 * GiB);
    assert.ok(entries[5].off > U32 && entries[7].off > U32, "offsets past 4 GiB");
    assert.ok(entries[3].off < U32 && entries[4].off >= U32);
    const lh = Buffer.alloc(64); fs.readSync(rfd, lh, 0, 64, entries[6].off);
    assert.equal(lh.readUInt32LE(0), 0x04034b50); assert.equal(lh.readUInt32LE(18), U32, "the local header defers to its ZIP64 sizes");
    assert.equal(Number(lh.readBigUInt64LE(30 + "huge.bin".length + 4)), 4.5 * GiB);
    const sm = Buffer.alloc(64); fs.readSync(rfd, sm, 0, 64, entries[5].off);
    assert.equal(sm.subarray(30 + 9, 30 + 9 + 13).toString(), "past four GiB");
    fs.closeSync(rfd);

    if (hasPython) { // an independent reader: sizes, offsets, and two small members read with their CRCs checked
      const py = pyList(file, ["after.txt", "last.txt"]);
      assert.deepEqual(py.list.map(x => [x[0], x[1], x[2]]), entries.map(e => [e.name, e.size, e.off]));
      assert.equal(py.read["after.txt"], "past four GiB"); assert.equal(py.read["last.txt"], "the end");
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("PZ-04 addFile streams a file with its CRC and skips one that is gone", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-z64-")); const f = path.join(dir, "data.bin");
    const body = Buffer.alloc(3 * 1024 * 1024 + 17, 7); fs.writeFileSync(f, body);
    let skipped = null;
    const buf = await inMemory(async z => { assert.equal(await z.addFile("d/data.bin", f), true); skipped = await z.addFile("gone", path.join(dir, "nope")); });
    assert.equal(skipped, false);
    const [e] = readZip(buf);
    assert.equal(e.name, "d/data.bin"); assert.ok(e.data.equals(body)); assert.equal(e.crc, zlib.crc32(body) >>> 0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
