#!/usr/bin/env node
/* Repository and CI policy, checked from the files (no network, no GitHub API), ids CIP-xx.
 *   CIP-01 every scripts/**\/*.test.js is run by a tier of scripts/test-all.js, and ci.yml runs the "tools" tier
 *   CIP-02 every action in every workflow is pinned by a full commit SHA; every checkout sets persist-credentials: false
 *   CIP-03 Dependabot: every ecosystem has a cooldown of at least 7 days; the Terraform modules are covered
 *   CIP-04 releases fail closed: no continue-on-error on an attestation, signing or publishing step or job; every job
 *          that holds id-token: write or signing secrets runs in the "release" environment; cosign is pinned >= 3.1.6
 *   CIP-05 the nightly model check sets SMC_MAX_STATES with SMC_BOUND=large
 *   CIP-06 the CI unit and server jobs set TRELLIS_NO_SKIP=1 (a skipped check fails there)
 *   CIP-07 no tracked symbolic link; no tracked file matches an ignore rule (git ls-files -ci --exclude-standard)
 *   CIP-08 every app/test suite asserts something (an assert, ok / eq / check call, or a FAIL line)
 *   CIP-09 CI service containers are pinned by digest
 *   CIP-10 CodeQL scans all languages; generated mobile projects are compiled in manual mode and results uploaded
 * Run: node scripts/ci-policy.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const YAML = require("yaml");

const ROOT = path.join(__dirname, "..");
const WF = path.join(ROOT, ".github", "workflows");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const workflows = fs.readdirSync(WF).filter(f => /\.ya?ml$/.test(f)).sort();
const wf = f => YAML.parse(fs.readFileSync(path.join(WF, f), "utf8"));
const stepsOf = job => job.steps || [];

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

t("CIP-01 every scripts test file is run by a tier; CI runs the tools tier", () => {
  const list = spawnSync(process.execPath, [path.join(ROOT, "scripts", "test-all.js"), "--list"], { cwd: ROOT, encoding: "utf8" }).stdout;
  const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === "node_modules" ? [] : walk(path.join(d, e.name))) : e.name.endsWith(".test.js") ? [path.join(d, e.name)] : []);
  for (const f of walk("scripts")) assert.ok(list.includes(f.split(path.sep).join("/")), `${f} is run by no tier of scripts/test-all.js (--list)`);
  const ci = wf("ci.yml");
  assert.ok(Object.values(ci.jobs).some(j => stepsOf(j).some(s => /scripts\/test-all\.js --only=tools\b/.test(s.run || ""))), "ci.yml runs node scripts/test-all.js --only=tools");
});

t("CIP-02 actions pinned by commit SHA; checkouts do not keep credentials", () => {
  for (const f of workflows) {
    for (const [name, job] of Object.entries(wf(f).jobs)) {
      if (job.uses) assert.match(job.uses, /^\.\/|@[0-9a-f]{40}$/, `${f} ${name}: reusable workflow pinned`);
      for (const s of stepsOf(job)) {
        if (!s.uses) continue;
        assert.match(s.uses, /^(\.\/|docker:\/\/.*@sha256:[0-9a-f]{64}$)|@[0-9a-f]{40}$/, `${f} ${name}: ${s.uses} is pinned by a full commit SHA`);
        if (/^actions\/checkout@/.test(s.uses)) assert.equal((s.with || {})["persist-credentials"], false, `${f} ${name}: checkout sets persist-credentials: false`);
      }
    }
  }
});

t("CIP-03 Dependabot: a cooldown everywhere, Terraform covered", () => {
  const dep = YAML.parse(read(".github/dependabot.yml"));
  for (const u of dep.updates) assert.ok(u.cooldown && u.cooldown["default-days"] >= 7, `${u["package-ecosystem"]} ${u.directory || u.directories}: cooldown default-days >= 7`);
  assert.ok(dep.updates.some(u => u["package-ecosystem"] === "terraform"), "a terraform entry");
  for (const u of dep.updates.filter(x => x["package-ecosystem"] === "terraform")) for (const d of u.directories || [u.directory]) {
    const base = path.join(ROOT, d.replace(/\/\*$/, ""));
    assert.ok(fs.existsSync(base), `terraform directory ${d} exists`);
  }
});

t("CIP-04 releases fail closed and sign only after approval", () => {
  const SIGN = /attest|cosign|\bsign|tauri-action/i; // a step that may never continue on error
  for (const f of ["release.yml", "container.yml"]) {
    for (const [name, job] of Object.entries(wf(f).jobs)) {
      const steps = stepsOf(job);
      const signs = (job.permissions || {})["id-token"] === "write" || steps.some(s => /secrets\.(APPLE|WINDOWS|ANDROID)/.test(JSON.stringify(s.env || {})));
      const publishes = signs || steps.some(s => /attest|cosign|tauri-action/.test(s.uses || "") || /\bgh release upload\b|\bcosign (sign|attest)\b/.test(s.run || "") || (/build-push-action/.test(s.uses || "") && String((s.with || {}).push) === "true"));
      if (publishes && name !== "create-release" && name !== "release-sbom") assert.equal(job.environment, "release", `${f} ${name}: signs or publishes, so it runs in the "release" environment`);
      if (publishes) assert.ok(!job["continue-on-error"], `${f} ${name}: no continue-on-error on a job that signs or publishes`);
      for (const s of steps) if (SIGN.test(`${s.uses || ""} ${s.name || ""}`)) assert.ok(!s["continue-on-error"], `${f} ${name}: "${s.name || s.uses}" may not continue on error`);
      for (const s of steps.filter(x => /cosign-installer/.test(x.uses || ""))) {
        const v = ((s.with || {})["cosign-release"] || "").replace(/^v/, "").split(".").map(Number);
        assert.ok(v.length === 3 && (v[0] > 3 || (v[0] === 3 && (v[1] > 1 || (v[1] === 1 && v[2] >= 6)))), `${f} ${name}: cosign-release pinned at 3.1.6 or later`);
      }
    }
  }
  const sec = Object.values(wf("release.yml").jobs).flatMap(j => stepsOf(j).filter(s => /attest-build-provenance/.test(s.uses || "")));
  assert.ok(sec.length >= 1, "release.yml attests the release files");
});

t("CIP-05 the nightly large model bound has room to complete", () => {
  const fuzz = wf("fuzz.yml");
  const steps = Object.values(fuzz.jobs).flatMap(stepsOf).filter(s => (s.env || {}).SMC_BOUND === "large");
  assert.ok(steps.length, "fuzz.yml runs the model checker at SMC_BOUND=large");
  for (const s of steps) assert.ok(Number((s.env || {}).SMC_MAX_STATES) >= 600000, "SMC_MAX_STATES >= 600,000 (SMC-04 needs 545,451 states; docs/testing.md)");
});

t("CIP-06 CI turns a skipped check into a failure", () => {
  const ci = wf("ci.yml");
  const run = (job, re) => stepsOf(ci.jobs[job]).find(s => re.test(s.run || ""));
  assert.equal((run("app-unit", /run-tests\.js --unit/).env || {}).TRELLIS_NO_SKIP, "1", "app-unit: TRELLIS_NO_SKIP=1");
  assert.ok(stepsOf(ci.jobs["app-unit"]).some(s => /ensureVendor/.test(s.run || "")), "app-unit fills app/vendor first (the SHA-384 checks need it)");
  assert.equal((run("server", /node --test test\/\*\.test\.js/).env || {}).TRELLIS_NO_SKIP, "1", "server: TRELLIS_NO_SKIP=1");
});

t("CIP-07 no tracked symlink, no tracked file an ignore rule matches", () => {
  const git = (...a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" });
  const inside = git("rev-parse", "--is-inside-work-tree");
  if (inside.error || inside.status !== 0) {
    if (process.env.TRELLIS_NO_SKIP === "1") assert.fail("not a git work tree (TRELLIS_NO_SKIP=1)");
    console.log("SKIP CIP-07: not a git work tree"); return;
  }
  const links = git("ls-files", "-s").stdout.split("\n").filter(l => l.startsWith("120000 ")).map(l => l.split("\t")[1]);
  assert.deepEqual(links, [], "tracked symbolic links (git rm --cached them)");
  assert.deepEqual(git("ls-files", "-ci", "--exclude-standard").stdout.split("\n").filter(Boolean), [], "tracked files that an ignore rule matches: stop tracking them or narrow the rule");
});

t("CIP-08 every app/test suite asserts something", () => {
  const dir = path.join(ROOT, "app", "test");
  const silent = fs.readdirSync(dir).filter(f => /\.(test|smoke)\.js$/.test(f))
    .filter(f => !/\bassert\b|\b(ok|eq|check|expect)\(|["'`]FAIL /.test(fs.readFileSync(path.join(dir, f), "utf8")));
  assert.deepEqual(silent, [], "suites without an assertion pass whatever happens");
});

t("CIP-09 CI service containers are pinned by digest", () => {
  for (const f of workflows) for (const [name, job] of Object.entries(wf(f).jobs)) for (const [svc, def] of Object.entries(job.services || {}))
    assert.match(String(def.image), /@sha256:[0-9a-f]{64}$/, `${f} ${name}: service ${svc} (${def.image}) pinned by digest`);
});

t("CIP-10 CodeQL covers all languages and traces both native builds", () => {
  const codeql = wf("codeql.yml");
  assert.ok(!workflows.includes("codeql-swift.yml"), "the old log-only workflow is retired");
  assert.ok(codeql.on.push.branches.includes("main") && codeql.on.pull_request.branches.includes("main"));
  assert.ok(codeql.on.schedule.length && Object.hasOwn(codeql.on, "workflow_dispatch"));
  // a cancelled scan of main is recorded as an error for its language, so only pull request scans may be cancelled
  assert.equal(codeql.concurrency["cancel-in-progress"], "${{ github.event_name == 'pull_request' }}");
  const job = codeql.jobs.analyze;
  assert.equal(job.permissions["security-events"], "write");
  assert.equal(job.strategy["fail-fast"], false);
  const matrix = job.strategy.matrix.include;
  assert.deepEqual(matrix.map(m => m.language).sort(), ["actions", "java-kotlin", "javascript-typescript", "rust", "swift"]);
  for (const m of matrix) assert.equal(m["build-mode"], m.native ? "manual" : "none", m.language);
  assert.equal(matrix.find(m => m.language === "java-kotlin").native, "android");
  assert.equal(matrix.find(m => m.language === "swift").native, "ios");
  assert.equal(matrix.find(m => m.language === "swift").os, "macos-latest");
  assert.equal(matrix.find(m => m.language === "java-kotlin").os, "ubuntu-latest");
  const steps = stepsOf(job);
  const init = steps.findIndex(s => /github\/codeql-action\/init@/.test(s.uses || ""));
  const analyze = steps.findIndex(s => /github\/codeql-action\/analyze@/.test(s.uses || ""));
  assert.ok(init >= 0 && analyze > init);
  assert.equal(steps[init].with.languages, "${{ matrix.language }}");
  assert.equal(steps[init].with["build-mode"], "${{ matrix.build-mode }}");
  assert.equal(steps[analyze].with.category, "/language:${{ matrix.language }}");
  assert.ok([undefined, "always", true].includes(steps[analyze].with.upload), "results are uploaded to code scanning");
  for (const [target, build, dir] of [
    ["android", /gradlew assembleDebug/, "mobile/android"],
    ["ios", /xcodebuild .*CODE_SIGNING_ALLOWED=NO/s, "mobile/ios/App"]
  ]) {
    const setup = steps.findIndex(s => (s.run || "").includes("setup-native.js " + target) && (s.run || "").includes("cap sync " + target));
    const compile = steps.findIndex(s => build.test(s.run || ""));
    assert.ok(setup >= 0 && setup < init && compile > init && compile < analyze, target + ": generate, initialize, compile, analyze");
    assert.equal(steps[setup].if, "matrix.native == '" + target + "'");
    assert.equal(steps[compile].if, steps[setup].if);
    assert.equal(steps[compile]["working-directory"], dir);
    assert.ok(!steps[compile]["continue-on-error"], target + ": compilation must succeed");
  }
  assert.ok(!job["continue-on-error"] && !steps[analyze]["continue-on-error"]);
});

console.log(`ci-policy.test.js: ${n} checks passed`);
