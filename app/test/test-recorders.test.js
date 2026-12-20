/* Test hooks that record user text (AI prompts, exported files, sent notices) keep it for their last 20 entries only
 * (js/core/core.js recentLog); older entries are blanked, the count still grows.
 *   TR-U01 recentLog: 25 prompts → length 25, the first 5 blank, the last 20 whole; objects become {}
 *   TR-U02 the recorders use it: AFA.test.prompts (js/settings/ai-switch.js), the page AI prompts (js/notes/docs-ai.js),
 *          the saved files (js/io/import-ui.js), the sent notices (js/spaces/collab.js), the AI build prompts (js/ai/ai-build.js)
 * Run: node app/test/test-recorders.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
const m = /function recentLog\(\) \{[^\n]*/.exec(read("core/core-persist.js"));
assert.ok(m, "recentLog found");
const recentLog = vm.runInNewContext("(() => { " + m[0] + " return recentLog; })()");

const a = recentLog(); for (let i = 0; i < 25; i++) a.push("secret " + i);
assert.equal(a.length, 25, "every entry counted");
assert.deepEqual([...a.slice(0, 5)], ["", "", "", "", ""], "older text dropped");
assert.equal(a[24], "secret 24"); assert.equal(a[5], "secret 5");
const b = recentLog(); for (let i = 0; i < 22; i++) b.push({ filename: "f" + i, text: "body " + i });
assert.equal(Object.keys(b[0]).length + Object.keys(b[1]).length, 0, "older objects emptied"); assert.equal(b[21].text, "body 21");
console.log("  ok - TR-U01 recentLog keeps the last 20 entries whole and blanks older ones");

for (const [f, re] of [["settings/ai-switch.js", /prompts: recentLog\(\)/], ["notes/docs-ai.js", /prompts: recentLog\(\)/], ["io/import-ui.js", /saved: recentLog\(\)/], ["spaces/collab.js", /sent: recentLog\(\)/], ["ai/ai-build.js", /prompts: recentLog\(\)/]])
  assert.ok(re.test(read(f)), f + " records through recentLog");
console.log("  ok - TR-U02 the recorders of prompts, saved files and sent notices use it\n\n2 checks passed");
