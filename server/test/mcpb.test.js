"use strict";
/* The MCP bundle of the local helper (server/mcpb/; state-of-the-art suggestion 22).

   MB-01  manifest.json parses; the keys a bundle needs; its version is the server's; it points at files that exist
          (the entry point, and every require() the helper reaches, server/mcpb/pack.js files())
   MB-02  read-only by default: allow_write defaults to false and is the only switch for TRELLIS_MCP_WRITE; the token is
          marked sensitive; the consent text names the AI provider and says stdio is not a sandbox
   MB-03  the tools it lists are the helper's own (src/mcp-tools.js HELPER_READ_TOOLS + HELPER_WRITE_TOOLS), and the
          bundle carries that file
   MB-04  pack.js writes a ZIP whose entries are the manifest and those files, and the same sources give the same bytes
   Run: cd server && node --test test/mcpb.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const DIR = path.join(__dirname, "..", "mcpb");
const ROOT = path.join(__dirname, "..", "..");
const m = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8"));
const pack = require("../mcpb/pack.js");

test("MB-01 the manifest parses and points at existing files", () => {
  for (const k of ["manifest_version", "name", "version", "description", "author", "server", "user_config", "license"]) assert.ok(m[k], k);
  assert.equal(m.version, require("../package.json").version);
  assert.equal(m.server.type, "node");
  assert.ok(fs.existsSync(path.join(ROOT, m.server.entry_point)), "entry_point exists: " + m.server.entry_point);
  assert.deepEqual(m.server.mcp_config.args, ["${__dirname}/" + m.server.entry_point]);
  for (const f of pack.files()) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  assert.ok(pack.files().includes("server/src/mcp-stdio.js") && pack.files().includes("server/package.json"));
  for (const u of ["documentation", "homepage"]) assert.match(m[u], /^https:\/\/github\.com\/walshd1\/trellis/);
  assert.ok(fs.existsSync(path.join(DIR, "README.md")));
});

test("MB-02 read-only by default; the token is sensitive; the consent text", () => {
  assert.equal(m.user_config.allow_write.type, "boolean");
  assert.equal(m.user_config.allow_write.default, false);
  assert.equal(m.server.mcp_config.env.TRELLIS_MCP_WRITE, "${user_config.allow_write}");
  assert.ok(!m.server.mcp_config.args.includes("--write"));
  assert.equal(m.user_config.token.sensitive, true);
  assert.equal(m.server.mcp_config.env.TRELLIS_SYNC_TOKEN, "${user_config.token}");
  for (const [k, v] of Object.entries(m.server.mcp_config.env)) { const ref = /^\$\{user_config\.(\w+)\}$/.exec(v); assert.ok(ref && m.user_config[ref[1]], k + " comes from a declared setting"); }
  assert.match(m.long_description, /AI provider/);
  assert.match(m.long_description, /not a sandbox/);
});

test("MB-03 the listed tools are the helper's", () => {
  const { HELPER_READ_TOOLS, HELPER_WRITE_TOOLS } = require("../src/mcp-tools");
  const names = HELPER_READ_TOOLS.concat(HELPER_WRITE_TOOLS).map(t => t.name);
  assert.deepEqual(m.tools.map(t => t.name).sort(), [...new Set(names)].sort());
  assert.ok(pack.files().includes("server/src/mcp-tools.js"), "the bundle carries the tool table");
});

test("MB-04 pack.js writes a reproducible ZIP of the manifest and the helper's files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-mcpb-"));
  const a = path.join(dir, "a.mcpb"), b = path.join(dir, "b.mcpb");
  const quiet = process.stdout.write; process.stdout.write = () => true;
  try { pack.main(["--out", a]); pack.main(["--out", b]); } finally { process.stdout.write = quiet; }
  const buf = fs.readFileSync(a);
  assert.ok(buf.equals(fs.readFileSync(b)), "the same bytes twice");
  // read the central directory back
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10); let p = buf.readUInt32LE(end + 16);
  const names = [];
  for (let i = 0; i < count; i++) {
    const n = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42), name = buf.subarray(p + 46, p + 46 + n).toString();
    names.push(name);
    if (name === "manifest.json") {
      const ln = buf.readUInt16LE(off + 26), size = buf.readUInt32LE(off + 18);
      const data = zlib.inflateRawSync(buf.subarray(off + 30 + ln, off + 30 + ln + size));
      assert.deepEqual(JSON.parse(data), m);
    }
    p += 46 + n + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  assert.deepEqual(names, ["manifest.json", ...pack.files()]);
});
