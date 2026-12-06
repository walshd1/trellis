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

// the inert target reads the editor's line shapes out of js/notes/editor-core.js (no copy to drift) and stops when they are gone
{
  const fs = require("node:fs");
  const { EMBED_RE, IMGLINE_RE, regexLiteral } = require("../../scripts/fuzz/targets/inert.js").lineShapes;
  const core = fs.readFileSync(path.join(__dirname, "..", "js", "notes", "editor-core.js"), "utf8");
  for (const [name, re] of [["EMBED_RE", EMBED_RE], ["IMGLINE_RE", IMGLINE_RE]]) assert.ok(core.includes(`const ${name} = /${re.source}/${re.flags};`), name + " is the editor's own");
  assert.ok(EMBED_RE.test('[f](https://t.example/f.pdf "pdf")') && !EMBED_RE.test("[f](https://t.example/f.pdf)"));
  assert.ok(IMGLINE_RE.test("![a](https://t.example/p.gif)") && IMGLINE_RE.test('  ![a](b "t")  ') && !IMGLINE_RE.test("x ![a](b)"));
  assert.throws(() => regexLiteral("const OTHER = /x/;", "EMBED_RE", "editor-core.js"), /expected one regex literal `const EMBED_RE = \/…\/`.*found 0/);
  assert.throws(() => regexLiteral("const EMBED_RE = new RegExp('x');", "EMBED_RE", "editor-core.js"), /found 0/);
}

// the nightly workflow's two steps (--no-browser, --browser-only) cover every target once, with no list copied into fuzz.yml
{
  const list = (...a) => { const x = spawnSync(process.execPath, [path.join(__dirname, "..", "..", "scripts", "fuzz", "run.js"), "--list", ...a], { encoding: "utf8", env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("FUZZ_"))) }); assert.strictEqual(x.status, 0, x.stderr); return x.stdout.trim().split("\n"); };
  const all = list(), node = list("--no-browser"), browser = list("--browser-only");
  assert.ok(browser.length > 0 && browser.includes("sanitizer"), "the browser targets: " + browser);
  assert.deepStrictEqual(node.concat(browser).sort(), all.slice().sort(), "together, every target once");
  const yml = require("node:fs").readFileSync(path.join(__dirname, "..", "..", ".github", "workflows", "fuzz.yml"), "utf8");
  assert.match(yml, /run\.js --no-browser\b/); assert.match(yml, /run\.js --browser-only\b/);
  assert.ok(!/--target=/.test(yml), "fuzz.yml names no targets of its own");
  assert.strictEqual((yml.match(/date \+%s/g) || []).length, 1, "one seed for both steps");
}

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
