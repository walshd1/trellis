/* Runs ESLint's recommended rules over the tooling (eslint.config.js: scripts/*.js and server/scripts/*.js), ids LNT-xx;
 * the same check as npm run lint:tools. Run by node --test scripts/*.test.js. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { ESLint } = require("eslint");

const ROOT = path.join(__dirname, "..");

test("LNT-01 scripts/*.js and server/scripts/*.js pass ESLint's recommended rules", async () => {
  const dev = require("../package.json").devDependencies;
  const locked = require("../package-lock.json").packages;
  assert.match(dev["@eslint/js"], /^\d+\.\d+\.\d+$/, "@eslint/js must be an exact direct devDependency");
  assert.equal(dev["@eslint/js"], locked[""].devDependencies["@eslint/js"]);
  assert.equal(dev["@eslint/js"], locked["node_modules/@eslint/js"].version);
  const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: path.join(ROOT, "eslint.config.js") });
  const config = await eslint.calculateConfigForFile("scripts/bundle.js");
  for (const rule of ["no-useless-assignment", "preserve-caught-error"]) assert.equal(config.rules[rule][0], 2, rule + " is enabled before upgrading ESLint");
  const results = await eslint.lintFiles(["scripts", "server/scripts"]);
  const files = results.map(r => path.relative(ROOT, r.filePath));
  assert.ok(files.includes("scripts/run-tests.js") && files.includes("server/scripts/vendor.js"), "the tooling is linted");
  assert.ok(files.every(f => /^(scripts|server\/scripts)\/[^/]+\.js$/.test(f)), "only the tooling is linted: " + files.filter(f => !/^(scripts|server\/scripts)\/[^/]+\.js$/.test(f)).join(", "));
  const problems = results.flatMap(r => r.messages.map(m => `${path.relative(ROOT, r.filePath)}:${m.line}:${m.column} ${m.ruleId || "parse"}: ${m.message}`));
  assert.deepEqual(problems, [], "ESLint (npm run lint:tools)");
});

test("LNT-02 app/js and server/src have no unreachable code, duplicate keys or cases, or self-assignments", async () => {
  // Clean code audit SRV-23: a second "return true;" in server/src/webapp.js, an unreachable "return null;" in
  // app/js/projects/database.js and a key listed twice in one object of app/js/projects/project-pages.js. Only these four
  // rules: they find mistakes, not style, and need no knowledge of the app's globals.
  const rules = { "no-unreachable": "error", "no-dupe-keys": "error", "no-duplicate-case": "error", "no-self-assign": "error" };
  const regexp = (await import("eslint-plugin-regexp")).default; // not run here (npm run lint:regex does): a file's "eslint-disable-line regexp/…" names its rules
  const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: true, overrideConfig: [{ files: ["**/*.js"], languageOptions: { ecmaVersion: 2024, sourceType: "commonjs" }, linterOptions: { reportUnusedDisableDirectives: "off" }, plugins: { regexp }, rules }] });
  const probe = await eslint.lintText("function f() { return 1; return 2; }\nconst o = { a: 1, a: 2 };\n", { filePath: path.join(ROOT, "app", "js", "probe.js") });
  assert.deepEqual(probe[0].messages.map(m => m.ruleId).sort(), ["no-dupe-keys", "no-unreachable"], "the rules are on");
  const results = await eslint.lintFiles(["app/js", "server/src"]);
  assert.ok(results.length > 400, "the app and the server are linted: " + results.length + " files");
  const problems = results.flatMap(r => r.messages.map(m => `${path.relative(ROOT, r.filePath)}:${m.line}:${m.column} ${m.ruleId || "parse"}: ${m.message}`));
  assert.deepEqual(problems, []);
});

test("LNT-03 the Yjs lint input drops obsolete env directives without skipping regex checks", async () => {
  const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: path.join(ROOT, "eslint.regex.config.mjs") });
  const probe = await eslint.lintText("/* eslint-env browser */\nconst re = /^(a+)+$/;\n", { filePath: path.join(ROOT, "app/lib/yjs.js") });
  assert.deepEqual(probe[0].messages.map(m => m.ruleId), ["regexp/no-super-linear-backtracking"]);
  assert.equal(probe[0].messages[0].line, 2, "the original line number is preserved");
});
