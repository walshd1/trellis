#!/usr/bin/env node
"use strict";
/**
 * Pack the local MCP helper (src/mcp-stdio.js) as an MCP bundle (.mcpb: a ZIP with manifest.json at its root;
 * server/mcpb/README.md). Node built-ins only; no install.
 *
 *   node server/mcpb/pack.js [--out FILE]      default: dist/trellis-mcp-<version>.mcpb at the repository root
 *   node server/mcpb/pack.js --list            print the files that would go in, and stop
 *
 * The bundle mirrors the repository layout under server/, so the helper's relative require() calls work unchanged:
 * manifest.json, server/package.json, and every file src/mcp-stdio.js reaches through require("./…") or
 * require("../vendor/…") (found by reading the sources; a require inside try/catch is followed too). Nothing else of the
 * server (no data directory, no tokens) is packed. The ZIP entries are stored with a fixed time stamp and in sorted
 * order, so the same sources give the same bytes.
 *
 * API (tests): files() → [repository-relative path], zip(entries) → Buffer, main(argv). Tests: test/mcpb.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const SERVER = path.join(__dirname, "..");
const ROOT = path.join(SERVER, "..");
const MANIFEST = path.join(__dirname, "manifest.json");

/** The files the helper needs, as repository-relative paths (sorted). */
function files() {
  const m = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const entry = path.join(ROOT, m.server.entry_point);
  const seen = new Set();
  const visit = f => {
    if (seen.has(f)) return; seen.add(f);
    const text = fs.readFileSync(f, "utf8");
    for (const r of text.matchAll(/require\("(\.{1,2}\/[^"]+)"\)/g)) {
      let t = path.resolve(path.dirname(f), r[1]);
      if (!fs.existsSync(t) && fs.existsSync(t + ".js")) t += ".js";
      if (!fs.existsSync(t)) continue; // an optional module absent from this checkout
      if (t.endsWith(".json")) { seen.add(t); continue; }
      visit(t);
    }
  };
  visit(entry);
  seen.add(path.join(SERVER, "package.json"));
  return [...seen].map(f => path.relative(ROOT, f).split(path.sep).join("/")).sort();
}

/** A ZIP file (deflate, fixed 1980-01-01 time) of entries [{name, data}]. */
function zip(entries) {
  const locals = [], centrals = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8"), body = zlib.deflateRawSync(data, { level: 9 }), crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
    c.writeUInt32LE((0o100644 << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    locals.push(h, nameBuf, body); centrals.push(c, nameBuf);
    offset += h.length + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function main(argv = process.argv.slice(2)) {
  const list = files();
  if (argv.includes("--list")) { process.stdout.write(["manifest.json", ...list].join("\n") + "\n"); return 0; }
  const version = JSON.parse(fs.readFileSync(MANIFEST, "utf8")).version;
  const i = argv.indexOf("--out");
  const out = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : path.join(ROOT, "dist", `trellis-mcp-${version}.mcpb`);
  const entries = [{ name: "manifest.json", data: fs.readFileSync(MANIFEST) }].concat(list.map(f => ({ name: f, data: fs.readFileSync(path.join(ROOT, f)) })));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip(entries));
  process.stdout.write(`${out} (${entries.length} files)\n`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { files, zip, main };
