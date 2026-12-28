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
  for (const s of ["scripts/env-reference.js", "server/src/int-api-openapi.js", "scripts/testmap.js", "scripts/version.js"]) assert.ok(at(s) >= 0, s); // every generated file CONTRIBUTING.md lists, but the Helm render and the fetched schemas
  assert.equal(G.STEPS.find(s => s[1] === "scripts/version.js")[2], null, "versions are only checked: version.js sync changes them on purpose");
});

test("GEN-03 gen:check passes on the committed tree and writes nothing", () => {
  assert.deepEqual(G.vendorDiff(), [], "server/vendor matches what server/scripts/vendor.js writes");
  const r = spawnSync(process.execPath, [path.join(__dirname, "gen.js"), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /every generated file is up to date/);
});

test("GEN-04 .gitattributes marks the generated files, and only those, as linguist-generated (TOOL-06)", () => {
  const attr = files => spawnSync("git", ["check-attr", "linguist-generated", "--", ...files], { cwd: ROOT, encoding: "utf8" }).stdout.trim().split("\n").map(l => [l.split(": ")[0], l.endsWith(": set")]);
  const gen = ["app/lib/odf.js", "app/locales/fr.js", "server/vendor/odf.js", "docs/CODEMAP.md", "docs/TESTMAP.md", "docs/api/openapi.json", "deploy/k8s/single/trellis.yaml", "deploy/test/schemas/v1-configmap.json"];
  const src = ["app/src/lib/odf.js", "app/locales/fr.json", "docs/OPERATIONS.md", "deploy/k8s/values-single.yaml", "deploy/test/schemas/SOURCES.json", "server/src/server.js", "app/js/core/core.js"];
  for (const [f, set] of attr(gen)) assert.ok(set, f + " is generated: mark it linguist-generated");
  for (const [f, set] of attr(src)) assert.ok(!set, f + " is a source: it must not be marked generated");
});

test("GEN-05 every vendored output takes its source's file name, and gen:check flags one vendor.js no longer writes (A11 step 5)", () => {
  const { FILES, OPTIONAL } = require("../server/scripts/vendor.js");
  for (const { from, to } of FILES.concat(OPTIONAL)) assert.equal(to, path.basename(from), from + " is vendored as " + to);
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "gen-vendor-"));
  try {
    fs.cpSync(path.join(ROOT, "server", "vendor"), tmp, { recursive: true });
    assert.deepEqual(G.vendorDiff(tmp), []);
    fs.writeFileSync(path.join(tmp, "wave5-big.js"), "/* an old name */\n");
    assert.deepEqual(G.vendorDiff(tmp), ["server/vendor/wave5-big.js (not written by vendor.js)"]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
