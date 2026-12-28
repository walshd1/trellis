#!/usr/bin/env node
/* Performance benchmark at scale (wave 11): runs app/test/perf-app.js in Chromium against the real sync server and prints the
 * results next to the budgets (app/test/perf-budget.json) and the recorded baseline (before the wave-11 fixes).
 * A metric fails when it exceeds its budget by more than 20% (PERF_TOLERANCE). Not part of `npm test` (takes ~8 minutes
 * with the 5-minute memory soak).
 *   node scripts/perf.js            full run
 *   node scripts/perf.js --quick    20 s soak instead of 5 minutes (PERF_QUICK=1)
 *   node scripts/perf.js --only views,typing   some groups: startup, data, views, typing, sync, memory
 *   node scripts/perf.js --json f   also write the raw results to f, plus `tolerance` and `rows` (metric, value, budget,
 *                                   limit = budget × (1 + tolerance), status ok / warn / OVER)
 * With $GITHUB_STEP_SUMMARY set (GitHub Actions) it appends the same table as Markdown (.github/workflows/perf.yml).
 * docs/testing.md "Performance in CI". */
"use strict";
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const APP = path.join(__dirname, "..", "app");
const args = process.argv.slice(2);
const env = Object.assign({}, process.env);
if (args.includes("--quick")) env.PERF_QUICK = "1";
const oi = args.indexOf("--only"); if (oi >= 0 && args[oi + 1]) env.PERF_ONLY = args[oi + 1];
if (!env.NODE_PATH && fs.existsSync("/opt/node22/lib/node_modules")) env.NODE_PATH = "/opt/node22/lib/node_modules";
const out = path.join(os.tmpdir(), "trellis-perf-" + process.pid + ".json");
const r = spawnSync(process.execPath, [path.join(APP, "test", "perf-app.js"), "--json", out], { stdio: "inherit", env, timeout: 3600000 });
if (!fs.existsSync(out)) { console.error("perf-app.js produced no results"); process.exit(r.status || 1); }
const res = JSON.parse(fs.readFileSync(out, "utf8")); fs.rmSync(out, { force: true });
const B = JSON.parse(fs.readFileSync(path.join(APP, "test", "perf-budget.json"), "utf8"));
const tol = env.PERF_TOLERANCE !== undefined ? +env.PERF_TOLERANCE : 0.2;
const rows = Object.keys(res.results).map(k => {
  const v = res.results[k], b = B.budgets[k], base = (B.baseline || {})[k];
  const st = typeof b !== "number" ? "" : v > b * (1 + tol) ? "OVER" : v > b ? "warn" : "ok";
  return [k, base === undefined ? "" : String(base), String(v), b === undefined ? "" : String(b), st];
});
const w = [0, 1, 2, 3, 4].map(i => Math.max(...rows.map(x => x[i].length), ["metric", "baseline", "now", "budget", ""][i].length));
const line = x => x.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join("  ");
console.log("\n" + line(["metric", "baseline", "now", "budget", ""])); rows.forEach(x => console.log(line(x)));
const table = rows.map(([metric, , now, budget, status]) => ({ metric, value: +now, budget: budget === "" ? null : +budget, limit: budget === "" ? null : Math.round(+budget * (1 + tol) * 100) / 100, status: status || "no budget" }));
const ji = args.indexOf("--json"); if (ji >= 0 && args[ji + 1]) fs.writeFileSync(args[ji + 1], JSON.stringify(Object.assign({}, res, { tolerance: tol, rows: table }), null, 2));
if (env.GITHUB_STEP_SUMMARY) {
  const md = [`### Performance (${env.PERF_QUICK ? "quick, 20 s soak" : "full"}; fails above budget × ${1 + tol})`, "", "| Metric | Value | Budget | Limit | Status |", "|---|---:|---:|---:|---|"]
    .concat(table.map(r => `| ${r.metric} | ${r.value} | ${r.budget === null ? "" : r.budget} | ${r.limit === null ? "" : r.limit} | ${r.status === "OVER" ? "**OVER**" : r.status} |`));
  if (res.errors && res.errors.length) md.push("", "Errors:", ...res.errors.map(e => "- " + String(e).replace(/\n/g, " ")));
  fs.appendFileSync(env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n");
}
const over = rows.filter(x => x[4] === "OVER");
if (res.errors && res.errors.length) console.log("\nerrors:\n  " + res.errors.join("\n  "));
console.log(over.length ? `\n${over.length} metric(s) over budget (+${Math.round(tol * 100)}%)` : "\nall metrics within budget");
process.exit(over.length || (res.errors && res.errors.length) || r.status ? 1 : 0);
