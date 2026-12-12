/* Runs ESLint's recommended rules over the tooling (eslint.config.js: scripts/*.js and server/scripts/*.js), ids LNT-xx;
 * the same check as npm run lint:tools. Run by node --test scripts/*.test.js. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { ESLint } = require("eslint");

const ROOT = path.join(__dirname, "..");

test("LNT-01 scripts/*.js and server/scripts/*.js pass ESLint's recommended rules", async () => {
  const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: path.join(ROOT, "eslint.config.js") });
  const results = await eslint.lintFiles(["scripts", "server/scripts"]);
  const files = results.map(r => path.relative(ROOT, r.filePath));
  assert.ok(files.includes("scripts/run-tests.js") && files.includes("server/scripts/vendor.js"), "the tooling is linted");
  assert.ok(files.every(f => /^(scripts|server\/scripts)\/[^/]+\.js$/.test(f)), "only the tooling is linted: " + files.filter(f => !/^(scripts|server\/scripts)\/[^/]+\.js$/.test(f)).join(", "));
  const problems = results.flatMap(r => r.messages.map(m => `${path.relative(ROOT, r.filePath)}:${m.line}:${m.column} ${m.ruleId || "parse"}: ${m.message}`));
  assert.deepEqual(problems, [], "ESLint (npm run lint:tools)");
});
