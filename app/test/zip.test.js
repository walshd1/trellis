/* node test/zip.test.js — js/io/zip.js: pure-JS inflate and the ZIP reader used by the Todoist/TickTick/DGT/OmniFocus imports. */
"use strict";
const assert = require("node:assert");
const zlib = require("node:zlib");
const Zip = require("../js/io/zip.js");
let passed = 0, failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** Minimal ZIP writer for the tests (stored or deflated entries, central directory, end record). */
function makeZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const locals = [], centrals = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name); const raw = Buffer.from(f.data); const method = f.store ? 0 : 8;
    const body = method ? zlib.deflateRawSync(raw) : raw; const crc = crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, name, body); centrals.push(ch, name); off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(centrals); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

test("inflateRaw matches zlib for stored, fixed and dynamic blocks", () => {
  const samples = ["", "a", "hello hello hello hello", "x".repeat(70000), Array.from({ length: 3000 }, (_, i) => `row ${i},${(i * 7919) % 1000},Groceries`).join("\n")];
  for (const s of samples) {
    for (const level of [0, 1, 9]) assert.strictEqual(Buffer.from(Zip.inflateRaw(zlib.deflateRawSync(Buffer.from(s), { level }))).toString(), s);
    assert.strictEqual(Buffer.from(Zip.inflateRaw(zlib.deflateRawSync(Buffer.from(s), { strategy: zlib.constants.Z_FIXED }))).toString(), s);
  }
});
test("entries lists files (not folders); read returns their bytes", async () => {
  const z = makeZip([{ name: "Inbox.csv", data: "TYPE,CONTENT\ntask,Buy milk\n" }, { name: "dir/", data: "", store: true }, { name: "dir/Work.csv", data: "TYPE,CONTENT\ntask,Ship it\n", store: true }]);
  assert.ok(Zip.isZip(z));
  assert.deepStrictEqual(Zip.entries(z).map(e => e.name), ["Inbox.csv", "dir/Work.csv"]);
  const files = await Zip.read(z);
  assert.strictEqual(Buffer.from(files[0].data).toString(), "TYPE,CONTENT\ntask,Buy milk\n");
  assert.strictEqual(Buffer.from(files[1].data).toString(), "TYPE,CONTENT\ntask,Ship it\n");
});
test("textFiles keeps CSV/JSON entries, strips BOMs and skips macOS resource forks", async () => {
  const z = makeZip([{ name: "backup.json", data: "﻿{\"a\":1}" }, { name: "__MACOSX/._backup.json", data: "junk" }, { name: "photo.png", data: "PNG", store: true }]);
  const t = await Zip.textFiles(z);
  assert.deepStrictEqual(t.map(f => [f.name, f.text]), [["backup.json", "{\"a\":1}"]]);
});
test("write produces an archive that reads back (round trip, UTF-8 names)", async () => {
  const z = Zip.write([{ name: "Tâche un.md", data: "---\ntitle: Un\n---\n" }, { name: "b.md", data: "body" }]);
  const files = await Zip.read(z);
  assert.deepStrictEqual(files.map(f => [f.name, Buffer.from(f.data).toString()]), [["Tâche un.md", "---\ntitle: Un\n---\n"], ["b.md", "body"]]);
});
test("a damaged or fake archive throws a readable error", async () => {
  assert.throws(() => Zip.entries(new Uint8Array(Buffer.from("PK\u0003\u0004fake"))), /ZIP/);
  await assert.rejects(Zip.read(new Uint8Array(Buffer.from("not a zip at all"))), /ZIP/);
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log("  ok  ", name); } catch (e) { failed++; console.log("  FAIL", name, "\n", e); }
  }
  console.log(`\nzip: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
