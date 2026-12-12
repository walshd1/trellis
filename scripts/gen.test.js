/* Tests for scripts/gen.js (npm run gen / gen:check, every generator in dependency order), ids GEN-xx.
 * Run by node --test scripts/*.test.js. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const G = require("./gen.js");

const ROOT = path.join(__dirname, "..");

test("GEN-01 npm run gen and gen:check run scripts/gen.js", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.scripts.gen, "node scripts/gen.js");
  assert.equal(pkg.scripts["gen:check"], "node scripts/gen.js --check");
});

test("GEN-02 every generator exists; app/lib comes before server/vendor, the blocks of index.html before the code map", () => {
  const order = G.STEPS.map(s => s[1]);
  for (const s of order) assert.ok(fs.existsSync(path.join(ROOT, s)), s);
  const at = s => order.indexOf(s);
  assert.ok(at("scripts/esm-lib.js") < at("server/scripts/vendor.js"));
  assert.ok(at("scripts/i18n-embed.js") < at("scripts/codemap.js") && at("scripts/preload-sync.js") < at("scripts/codemap.js"));
  for (const s of ["scripts/env-reference.js", "scripts/testmap.js", "scripts/version.js"]) assert.ok(at(s) >= 0, s);
  assert.equal(G.STEPS.find(s => s[1] === "scripts/version.js")[2], null, "versions are only checked: version.js sync changes them on purpose");
});

test("GEN-03 gen:check passes on the committed tree and writes nothing", () => {
  assert.deepEqual(G.vendorDiff(), [], "server/vendor matches what server/scripts/vendor.js writes");
  const r = spawnSync(process.execPath, [path.join(__dirname, "gen.js"), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /every generated file is up to date/);
});
