#!/usr/bin/env node
/* Runs every generator of the repository in dependency order (npm run gen), or each one's check (npm run gen:check).
 *   node scripts/gen.js           rewrite every generated file
 *   node scripts/gen.js --check   exit 1 when any generated file is out of date; writes nothing
 * Order: app/lib from app/src/lib (esm-lib.js) first, since the server's vendor/ copies app/lib; then server/vendor
 * (server/scripts/vendor.js, which has no check of its own: gen.js compares the files it would write); the locale scripts
 * and the embedded English block (i18n-embed.js) and the preload block of app/index.html (preload-sync.js), both before
 * docs/CODEMAP.md (codemap.js), which counts index.html and the start-up scripts; the env table in docs/OPERATIONS.md
 * (env-reference.js); the public API description docs/api/openapi.json (server/src/int-api-openapi.js); docs/TESTMAP.md (testmap.js); last the version check (version.js --check, check-only in both
 * modes: `node scripts/version.js sync` changes versions on purpose). deploy/k8s is left out: its renderer needs Helm or
 * Docker (node scripts/k8s-render.js), and so are deploy/test/schemas (node scripts/k8s-schemas.js fetches them). No dependencies. Tests: scripts/gen.test.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "app");
const check = process.argv.includes("--check");

/** [label, script, args to write, args to check]; a null write runs the check in both modes. */
const STEPS = [
  ["app/lib (ES-module sources)", "scripts/esm-lib.js", [], ["--check"]],
  ["app/lib/hpke.js, app/lib/yjs.js (the npm packages joined)", "scripts/lib-bundle.js", [], ["--check"]],
  ["server/vendor", "server/scripts/vendor.js", [APP], null],
  ["locales and the embedded English block", "scripts/i18n-embed.js", [], ["--check"]],
  ["index.html preload block", "scripts/preload-sync.js", [], ["--check"]],
  ["docs/CODEMAP.md", "scripts/codemap.js", [], ["--check"]],
  ["docs/OPERATIONS.md environment table", "scripts/env-reference.js", [], ["--check"]],
  ["docs/api/openapi.json", "server/src/int-api-openapi.js", ["--write"], ["--check"]],
  ["docs/TESTMAP.md", "scripts/testmap.js", [], ["--check"]],
  ["versions (check only)", "scripts/version.js", null, ["--check"]],
];

/**
 * The paths under server/vendor (or `out`) that differ from what server/scripts/vendor.js would write from app/, and the
 * files there it no longer writes (a renamed output left behind) → [] when current.
 */
function vendorDiff(out = path.join(ROOT, "server", "vendor")) {
  const { FILES, OPTIONAL, ARGON } = require(path.join(ROOT, "server", "scripts", "vendor.js"));
  const bad = [];
  const written = new Set(FILES.concat(OPTIONAL).map(e => e.to).concat(ARGON.file));
  for (const f of fs.readdirSync(out)) if (!written.has(f)) bad.push("server/vendor/" + f + " (not written by vendor.js)");
  for (const { from, to } of FILES.concat(OPTIONAL)) {
    const want = `/* Vendored from the Trellis app (${from}) by \`npm run vendor\`. Do not edit here; edit the app and re-run. */\n` + fs.readFileSync(path.join(APP, from), "utf8");
    const f = path.join(out, to);
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== want) bad.push("server/vendor/" + to);
  }
  const argon = path.join(out, ARGON.file);
  const sri = buf => "sha384-" + crypto.createHash("sha384").update(buf).digest("base64");
  if (!fs.existsSync(argon) || sri(fs.readFileSync(argon)) !== ARGON.integrity) bad.push("server/vendor/" + ARGON.file);
  return bad;
}

module.exports = { STEPS, vendorDiff };
if (require.main !== module) return;

const failed = [];
for (const [label, script, write, verify] of STEPS) {
  if (check && script === "server/scripts/vendor.js") {
    const bad = vendorDiff();
    console.log(bad.length ? `gen: ${label} out of date: ${bad.join(", ")} (run: cd server && node scripts/vendor.js ../app)` : `gen: ${label} up to date`);
    if (bad.length) failed.push(label);
    continue;
  }
  const args = check || !write ? verify : write;
  const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, encoding: "utf8" });
  const said = (r.stdout + r.stderr).trim().split("\n").filter(Boolean);
  console.log(`gen: ${label}: ${said.length > 3 ? said.slice(-3).join(" / ") : said.join(" / ")}`);
  if (r.status !== 0) failed.push(label);
}
if (failed.length) { console.log(`gen: ${check ? "out of date" : "failed"}: ${failed.join(", ")}${check ? " (run npm run gen)" : ""}`); process.exit(1); }
console.log(`gen: ${check ? "every generated file is up to date" : "done"}`);
