#!/usr/bin/env node
/* One command for every test tier (docs/testing.md). Runs, in order, the tiers this machine can run and skips the others
 * with a reason, then prints a summary table.
 *
 *   node scripts/test-all.js [--only=a,b] [--skip=a,b] [--fast] [--json=report.json] [--smoke-shards=N]
 *                            [--build-image] [--verbose] [--list]
 *
 *   --only / --skip   tier names (see --list); --only also runs tiers that --fast would leave out
 *   --fast            leave out the slow tiers (smoke, containers, k3s, loadtest, chaos-ha)
 *   --json=path       write the results as JSON (tier, status, seconds, reason, command, log)
 *   --smoke-shards=N  run the Playwright smoke suites in N parallel shards (default: half the CPUs, 1-4)
 *   --build-image     build trellis-sync-server:local first when Docker is up and the image is missing
 *   --verbose         stream each tier's output instead of only its log file
 *   --list            print the tiers and whether they would run here, and exit
 *
 * Every tier's output goes to a log file (path in the table). Exit status 1 when any tier that ran failed; skipped tiers
 * never fail the run. CI runs most tiers as separate jobs (.github/workflows/ci.yml); this script is for the owner's
 * machine and for the manual "all tiers" workflow run. */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const SERVER = path.join(ROOT, "server");
const NODE = process.execPath;

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  if (!m) { console.error(`test-all: unknown argument ${a}`); process.exit(2); }
  return [m[1], m[2] === undefined ? true : m[2]];
}));
const list = v => (typeof v === "string" ? v.split(",").map(s => s.trim()).filter(Boolean) : []);
const ONLY = list(args.only), SKIP = list(args.skip);
const FAST = !!args.fast, VERBOSE = !!args.verbose;
const SHARDS = Math.max(1, Math.min(8, +args["smoke-shards"] || Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)))));

// ---------------------------------------------------------------- probes (cached)
const memo = new Map();
const once = (key, fn) => () => { if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };
const exists = p => fs.existsSync(path.join(ROOT, p));
const quiet = (cmd, argv, opts = {}) => spawnSync(cmd, argv, { stdio: "ignore", timeout: 20000, ...opts });
const onPath = cmd => quiet(process.platform === "win32" ? "where" : "sh", process.platform === "win32" ? [cmd] : ["-c", `command -v ${cmd}`]).status === 0;
const resolvable = mod => { try { require.resolve(mod, { paths: [ROOT] }); return true; } catch { return false; } };
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const dockerUp = once("docker", () => onPath("docker") && quiet("docker", ["info"]).status === 0);
const testImage = process.env.TRELLIS_TEST_IMAGE || "trellis-sync-server:local";
const haveImage = once("image", () => dockerUp() && quiet("docker", ["image", "inspect", testImage]).status === 0);
const terraformBin = once("tf", () => process.env.TERRAFORM || (onPath("terraform") ? "terraform" : onPath("tofu") ? "tofu" : ""));
const chromium = once("chromium", () => {
  if (!resolvable("playwright")) return "";
  try { const p = require(require.resolve("playwright", { paths: [ROOT] })).chromium.executablePath(); return fs.existsSync(p) ? p : ""; } catch { return ""; }
});
const nodeModules = once("nm", () => fs.existsSync(path.join(ROOT, "node_modules")));
const serverTests = (filter) => fs.readdirSync(path.join(SERVER, "test")).filter(f => f.endsWith(".test.js") && filter(f)).sort().map(f => path.join("test", f));
const isHa = f => /^n-ha/.test(f);
// The tooling tests: every scripts/*.test.js (found by name, so a new file is picked up without a list) except the two
// that have a tier of their own (build, typecheck). scripts/ci-policy.test.js checks that each one is run by a tier.
const OWN_TIER = new Set(["build-web.test.js", "typecheck.test.js"]);
const toolTests = () => fs.readdirSync(path.join(ROOT, "scripts")).filter(f => f.endsWith(".test.js") && !OWN_TIER.has(f)).sort().map(f => path.join("scripts", f));

// ---------------------------------------------------------------- tiers
// need(): "" when the tier can run here, else the reason it is skipped. steps(): the commands, run in order (an array of
// { cmd, argv, cwd, env }); a tier with several parallel steps sets parallel: true, one whose steps are independent and
// should all run even after a failure sets keepGoing: true.
const TIERS = [
  {
    name: "unit", what: "app unit tests (scripts/run-tests.js --unit)",
    need: () => nodeModules() ? "" : "node_modules missing: npm ci",
    steps: () => [{ argv: [NODE, "scripts/run-tests.js", "--unit"] }],
  },
  {
    name: "smoke", slow: true, what: "app Playwright smoke suites (scripts/run-tests.js --smoke), in parallel shards",
    need: () => !nodeModules() ? "node_modules missing: npm ci" : !chromium() ? "Playwright Chromium missing: npx playwright install chromium" : "",
    parallel: true,
    steps: () => Array.from({ length: SHARDS }, (_, i) => ({ argv: [NODE, "scripts/run-tests.js", "--smoke", `--shard=${i + 1}/${SHARDS}`], label: `shard ${i + 1}/${SHARDS}` })),
  },
  {
    name: "server", what: "sync server suite (server/test/*.test.js without the n-ha* chaos tests)",
    need: () => "",
    steps: () => [{ argv: [NODE, "--test", ...serverTests(f => !isHa(f))], cwd: SERVER }],
  },
  {
    name: "build", what: "build script tests (scripts/build-web.test.js)",
    need: () => nodeModules() ? "" : "node_modules missing: npm ci",
    steps: () => [{ argv: [NODE, "scripts/build-web.test.js"] }],
  },
  {
    name: "tools", what: () => `tooling tests: ${toolTests().join(", ")}`,
    need: () => nodeModules() ? "" : "node_modules missing: npm ci",
    keepGoing: true, // independent files: run them all and report every failure
    steps: () => toolTests().map(f => ({ argv: [NODE, f] })),
  },
  {
    name: "fuzz", what: "fuzzers in CI mode (scripts/fuzz/run.js --ci)",
    need: () => exists("scripts/fuzz/run.js") ? "" : "scripts/fuzz/run.js not on this branch",
    steps: () => [{ argv: [NODE, "scripts/fuzz/run.js", "--ci"] }],
  },
  {
    name: "regex-lint", what: "regular-expression lint (npm run lint:regex)",
    need: () => !(pkg.scripts || {})["lint:regex"] ? "no lint:regex script on this branch" : !resolvable("eslint/package.json") ? "eslint missing: npm ci" : "",
    steps: () => [{ argv: [NODE, path.join(ROOT, "node_modules", "eslint", "bin", "eslint.js"), ...npmScriptArgs("lint:regex", "eslint")] }],
  },
  {
    name: "typecheck", what: "TypeScript over every app script: per-file ratchet and strict tier (npm run typecheck), and its tests (scripts/typecheck.test.js)",
    need: () => !(pkg.scripts || {}).typecheck ? "no typecheck script" : !resolvable("typescript/package.json") ? "typescript missing: npm ci" : "",
    steps: () => [{ argv: [NODE, ...npmScriptArgs("typecheck", "node")] }, { argv: [NODE, path.join(ROOT, "scripts", "typecheck.test.js")] }],
  },
  {
    name: "deploy", what: "deploy configuration: chart schemas and policy, Compose / Dockerfile hardening, alert rules (no Docker needed)",
    need: () => !nodeModules() ? "node_modules missing: npm ci" : "",
    steps: () => [{ argv: [NODE, "--test", "deploy/test/k8s.test.js", "deploy/test/observability.test.js", "deploy/test/docker-static.test.js"] }],
  },
  {
    name: "containers", slow: true, what: "Docker: promtool / amtool / caddy, then the image and real Compose stacks (deploy/test)",
    need: () => !nodeModules() ? "node_modules missing: npm ci" : !dockerUp() ? "Docker unavailable" : "",
    steps: () => [{ argv: [NODE, "--test", "deploy/test/tools.test.js", ...(haveImage() ? ["deploy/test/container.test.js"] : [])] }],
    note: () => dockerUp() && !haveImage() ? `container.test.js left out: image ${testImage} missing (--build-image)` : "",
  },
  {
    name: "k3s", slow: true, what: "k3s in Docker: the rendered manifests under the restricted Pod Security Standard (deploy/test/k3s.test.js)",
    need: () => !nodeModules() ? "node_modules missing: npm ci" : !dockerUp() ? "Docker unavailable" : !haveImage() ? `image ${testImage} missing (--build-image)` : "",
    steps: () => [{ argv: [NODE, "--test", "deploy/test/k3s.test.js"], env: { OOPS_K3S: "1" } }],
  },
  {
    name: "terraform", what: "Terraform / OpenTofu fmt, validate and mock-provider tests (scripts/tf-check.sh)",
    need: () => !exists("scripts/tf-check.sh") ? "scripts/tf-check.sh not on this branch" : !terraformBin() ? "terraform / tofu not installed (set TERRAFORM=/path)" : !onPath("bash") ? "bash missing" : "",
    // TF_CHECK_DIRS="proxmox bare-metal" limits it to some modules / examples (e.g. the providers you have mirrored)
    steps: () => [{ argv: ["bash", "scripts/tf-check.sh", ...(process.env.TF_CHECK_DIRS || "").split(/\s+/).filter(Boolean)], env: { TERRAFORM: terraformBin() } }],
  },
  {
    name: "loadtest", slow: true, what: "load-test tool smoke: histograms, scheduler and a short distributed run (scripts/loadtest/loadtest.test.js)",
    need: () => exists("scripts/loadtest/loadtest.test.js") ? "" : "scripts/loadtest not on this branch",
    steps: () => [{ argv: [NODE, "--test", "scripts/loadtest/loadtest.test.js"] }],
  },
  {
    name: "chaos-ha", slow: true, what: "HA and chaos tests: replication, promotion, fencing (server/test/n-ha*.test.js)",
    need: () => serverTests(isHa).length ? "" : "no server/test/n-ha*.test.js",
    steps: () => [{ argv: [NODE, "--test", ...serverTests(isHa)], cwd: SERVER }],
  },
];

/** The arguments of an npm script that calls `bin`, so it runs without npm (which may not be on PATH next to node). */
function npmScriptArgs(script, bin) {
  return argsOf(String(pkg.scripts[script]), script, bin);
}
/** The same for a script of one or more `bin` calls joined by && (npm run typecheck: two tsc projects), one list per call. */
function npmScriptRuns(script, bin) {
  return String(pkg.scripts[script]).split("&&").map(cmd => argsOf(cmd, script, bin));
}
function argsOf(cmd, script, bin) {
  const words = cmd.trim().split(/\s+/);
  if (words[0] !== bin) throw new Error(`package.json script ${script} no longer starts with ${bin}`);
  return words.slice(1);
}

const names = TIERS.map(t => t.name);
const whatOf = t => (typeof t.what === "function" ? t.what() : t.what);
for (const n of [...ONLY, ...SKIP]) if (!names.includes(n)) { console.error(`test-all: unknown tier ${n} (tiers: ${names.join(", ")})`); process.exit(2); }

/** Why a tier is skipped by the options ("" when selected). */
function deselected(t) {
  if (ONLY.length && !ONLY.includes(t.name)) return "not in --only";
  if (SKIP.includes(t.name)) return "--skip";
  if (FAST && t.slow && !ONLY.includes(t.name)) return "--fast";
  return "";
}

if (args.list) {
  for (const t of TIERS) {
    const why = deselected(t) || t.need();
    console.log(`${t.name.padEnd(11)} ${why ? "skip: " + why : "runs"}${t.slow ? "  (slow)" : ""}\n            ${whatOf(t)}`);
  }
  process.exit(0);
}

// ---------------------------------------------------------------- running
const LOGS = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-test-all-"));

/** Run one step; resolves { code, tail } with the last lines of its output. */
function runStep(step, log) {
  return new Promise(resolve => {
    const [cmd, ...argv] = step.argv;
    const child = spawn(cmd, argv, { cwd: step.cwd || ROOT, env: { ...process.env, ...(step.env || {}) }, stdio: ["ignore", "pipe", "pipe"] });
    const out = fs.createWriteStream(log, { flags: "a" });
    out.write(`$ ${step.argv.map(a => (a.startsWith(ROOT) ? path.relative(ROOT, a) : a)).join(" ")}\n`);
    let tail = "";
    const take = chunk => {
      out.write(chunk);
      if (VERBOSE) process.stdout.write(step.label ? String(chunk).replace(/^(?=.)/gm, `[${step.label}] `) : chunk);
      tail = (tail + chunk).slice(-8000);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", err => { take(`\n${err.message}\n`); });
    child.on("close", code => { out.end(); resolve({ code: code === null ? 1 : code, tail }); });
  });
}

const lastLines = (s, n) => s.split("\n").map(l => l.trimEnd()).filter(l => l && !l.startsWith("[agent-proxy]")).slice(-n);

async function main() {
  const startedAt = new Date().toISOString();
  if (args.json === true) { console.error("test-all: --json needs a path, e.g. --json=test-all.json"); process.exit(2); }
  if (args["build-image"] && dockerUp() && !haveImage()) {
    console.log(`== building ${testImage} (docker build -f server/Dockerfile)`);
    const r = spawnSync("docker", ["build", "-f", "server/Dockerfile", "-t", testImage, "."], { cwd: ROOT, stdio: "inherit" });
    memo.delete("image");
    if (r.status !== 0) console.log("image build failed; the tiers that need it are skipped");
  }

  const results = [];
  for (const t of TIERS) {
    const why = deselected(t) || t.need();
    if (why) { results.push({ tier: t.name, status: "SKIP", seconds: 0, reason: why }); continue; }
    const log = path.join(LOGS, `${t.name}.log`);
    const steps = t.steps();
    console.log(`== ${t.name}: ${whatOf(t)}`);
    const start = Date.now();
    const runs = t.parallel ? await Promise.all(steps.map(s => runStep(s, path.join(LOGS, `${t.name}-${(s.label || "").replace(/\W+/g, "-")}.log`))))
      : await steps.reduce(async (prev, s) => { const acc = await prev; if (!t.keepGoing && acc.some(r => r.code !== 0)) return acc; return [...acc, await runStep(s, log)]; }, Promise.resolve([]));
    const ok = runs.every(r => r.code === 0);
    const seconds = Math.round((Date.now() - start) / 100) / 10;
    const tails = runs.map(r => r.tail).join("\n");
    // node --test ends with "# pass N" / "# fail N" lines; other runners with a one-line verdict
    const counts = ["pass", "fail", "skipped"].map(k => [k, [...tails.matchAll(new RegExp(`^# ${k} (\\d+)$`, "gm"))].reduce((n, m) => n + +m[1], 0)]);
    const summary = /^# pass \d+$/m.test(tails) ? counts.map(([k, n]) => `${n} ${k}`).join(", ") : lastLines(tails, 1)[0] || "";
    const note = t.note ? t.note() : "";
    results.push({ tier: t.name, status: ok ? "PASS" : "FAIL", seconds, reason: [note, summary].filter(Boolean).join("; "), log: t.parallel ? LOGS : log, command: steps.map(s => s.argv.join(" ")).join(" && ") });
    console.log(`   ${ok ? "PASS" : "FAIL"} in ${seconds}s`);
    if (!ok && !VERBOSE) for (const r of runs.filter(x => x.code !== 0)) console.log(lastLines(r.tail, 30).map(l => "   | " + l).join("\n"));
  }

  // summary table
  const rows = results.map(r => [r.tier, r.status, r.status === "SKIP" ? "" : `${r.seconds}s`, (r.reason || "").slice(0, 90)]);
  const head = ["tier", "status", "time", "note"];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
  const line = cells => cells.map((c, i) => c.padEnd(width[i])).join("  ").trimEnd();
  console.log("\n" + line(head) + "\n" + line(width.map(w => "-".repeat(w))));
  for (const r of rows) console.log(line(r));
  const failed = results.filter(r => r.status === "FAIL").length;
  const ran = results.filter(r => r.status !== "SKIP").length;
  console.log(`\n${ran} tier(s) ran, ${failed} failed, ${results.length - ran} skipped. Logs: ${LOGS}`);

  if (typeof args.json === "string" && args.json) {
    const report = { startedAt, finishedAt: new Date().toISOString(), node: process.version, platform: `${process.platform}-${process.arch}`, fast: FAST, logs: LOGS, results };
    fs.mkdirSync(path.dirname(path.resolve(args.json)), { recursive: true });
    fs.writeFileSync(args.json, JSON.stringify(report, null, 2) + "\n");
    console.log(`JSON report: ${args.json}`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
