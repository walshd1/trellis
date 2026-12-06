/* Fuzzing, CI mode (docs/testing-fuzz.md): runs `node scripts/fuzz/run.js --ci` — every regression fixture in
   scripts/fuzz/corpus (minimised inputs that once crashed, hung or broke a property, each fixed) and a short seeded run of
   every Node target (importers, parsers, ICS, ZIP, ODF, sync merge, CRDT fields, delta sync, roster, device auth, admin passkeys
   and their CBOR, inert images and inbound mail, the account-export ZIP64 writer, CalDAV iCalendar, the sync server).
   Deterministic: seed 1, fixed iteration counts (FUZZ_* variables in the environment are ignored here); the browser
   targets (sanitizer, settings-file) run in app/test/fuzz-sanitizer.smoke.js. Under 60 s. Run: node app/test/fuzz.test.js */
"use strict";
const assert = require("node:assert");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const t0 = Date.now();
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("FUZZ_"))); // the CI run is always the same run
const r = spawnSync(process.execPath, [path.join(__dirname, "..", "..", "scripts", "fuzz", "run.js"), "--ci"], { encoding: "utf8", timeout: 170000, env });
const out = String(r.stdout || "") + String(r.stderr || "");
const secs = (Date.now() - t0) / 1000;
if (r.status !== 0) console.log(out);
assert.strictEqual(r.status, 0, "the fuzz run (CI mode) found failures or crashed");
assert.ok(/fuzz: no failures/.test(out), "the run reports no failures");
const fixtures = [...out.matchAll(/(\d+) fixtures/g)].reduce((n, m) => n + +m[1], 0);
assert.ok(fixtures > 0, "the regression fixtures ran");
console.log(`fuzz.test.js: CI fuzz run passed (${fixtures} fixtures, ${secs.toFixed(1)} s)`);
if (secs > 60) console.log("  note: slower than the 60 s budget on this machine");
