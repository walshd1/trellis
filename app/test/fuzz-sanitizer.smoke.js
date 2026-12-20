/* Fuzzing, browser targets (docs/testing-fuzz.md): `node scripts/fuzz/run.js --ci --browser --target=sanitizer,settings-file`
   in Chromium — the sanitizer (no script, event handler or javascript: URL survives Sanitizer.html or the Markdown renderer,
   also after re-parsing) and Settings → Import settings (plan / apply / undo on mutated files), with their regression
   fixtures. Seed 1, fixed counts. Run: node app/test/fuzz-sanitizer.smoke.js */
"use strict";
const path = require("node:path");
const { spawnSync } = require("node:child_process");
require("./browser-lib.js"); // checks TRELLIS_BROWSER; the fuzz runner (scripts/fuzz/lib/browser.js) launches that engine

const r = spawnSync(process.execPath, [path.join(__dirname, "..", "..", "scripts", "fuzz", "run.js"), "--ci", "--browser", "--target=sanitizer,settings-file"], { encoding: "utf8", timeout: 600000, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("FUZZ_"))) });
const out = String(r.stdout || "") + String(r.stderr || "");
console.log(out.trim());
if (r.status !== 0 || !/fuzz: no failures/.test(out)) { console.log("FAIL the browser fuzz targets found failures"); process.exit(1); }
console.log("  ok - sanitizer and settings-file fuzz targets (CI mode)");
