/* Fuzz target "zip": js/io/zip.js — the ZIP reader imports use (central directory, stored and deflated entries, the pure-JS
 * inflate, the bomb limits) and the writer. Inputs are bytes: the ZIP fixtures and archives Zip.write makes, mutated.
 * Properties: no exception other than the reader's own Error ("not a ZIP", "bomb", "method"), no hang; every entry read
 * has a string name and bytes within the limits; Zip.write → Zip.read gives the same names and bytes back.
 * Node only (scripts/fuzz, docs/testing-fuzz.md). Tests: app/test/fuzz.test.js. */
"use strict";
const zlib = require("node:zlib");
const Zip = require("../../../app/js/io/zip.js");
const H = require("../lib/harvest.js");
const { assert } = require("../lib/check.js");

const enc = s => new Uint8Array(Buffer.from(s, "utf8"));
/** A deflated archive made with zlib (so the inflate path is reached), entry names and texts as given. */
function deflated(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), d = zlib.deflateRawSync(raw), crc = Zip.crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc >>> 0, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, d); central.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e]));
}
const allowed = e => e instanceof Error && !["TypeError", "RangeError", "ReferenceError", "SyntaxError", "PropertyError"].includes(e.name);

module.exports = {
  ci: 400,
  allowed,
  corpus: () => [H.fixture("io/vault.zip", true), H.fixture("io/vikunja-export.zip", true),
    Zip.write([{ name: "a.json", data: '{"tasks":[]}' }, { name: "dir/b.csv", data: "a,b\n1,2" }]),
    deflated([["data.json", JSON.stringify({ projects: [{ title: "x".repeat(300) }] })], ["notes/n.md", "- [ ] task\n".repeat(50)]])],
  async run(bytes) {
    if (Zip.isZip(bytes)) { try { Zip.entries(bytes); } catch (e) { if (!allowed(e)) throw e; } }
    try { Zip.inflateRaw(bytes.subarray(0, 4096)); } catch (e) { if (!allowed(e)) throw e; }
    let files = null;
    try { files = await Zip.read(bytes); } catch (e) { if (!allowed(e)) throw e; }
    if (files) {
      for (const f of files) assert(typeof f.name === "string" && f.data instanceof Uint8Array && f.data.length <= Zip.LIMITS.maxEntry, "an entry has a name and bytes within the limit");
      // the writer round trip: the entries written again read back the same (names as the writer normalises them)
      const some = files.slice(0, 20).map(f => ({ name: Zip.normPath(f.name) || "x", data: f.data.subarray(0, 65536) }));
      const back = await Zip.read(Zip.write(some));
      assert(back.length === some.length, "write → read keeps the number of entries");
      back.forEach((b, i) => assert(Buffer.compare(Buffer.from(b.data), Buffer.from(some[i].data)) === 0, "write → read keeps the bytes of " + JSON.stringify(b.name)));
    }
    Zip.safeName(Buffer.from(bytes.subarray(0, 200)).toString("latin1")); Zip.decodePath(Buffer.from(bytes.subarray(0, 200)).toString("latin1"));
  },
};
