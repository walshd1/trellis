// The retry rule of scripts/run-tests.js: a suite that fails is run once more when retry(f) says so. Failing twice is a
// failure; failing then passing is "flaky": the run passes, and the suite is named in the log and the job summary so the
// intermittent failure stays visible. Exposes {runAll, report, runRepeated, repeatReport, startStress}.
// The flake finder (run-tests.js --repeat=N, --stress[=W]): runRepeated runs every suite N times with no retry and
// repeatReport names each suite that failed in any of them; startStress keeps W busy processes running meanwhile, so the
// suites run on a contended CPU (the condition a fixed sleep that is just long enough on an idle machine fails under).

/** Runs each file with run(f, attempt) → bool (attempt 1 or 2); → {failed: [f], flaky: [f]}. */
function runAll(files, run, retry = () => false) {
  const failed = [], flaky = [];
  for (const f of files) {
    if (run(f, 1)) continue;
    if (retry(f) && run(f, 2)) flaky.push(f); else failed.push(f);
  }
  return { failed, flaky };
}

/** The closing lines of a run, and the Markdown for the CI job summary ("" when nothing was flaky or failed). */
function report({ failed, flaky }) {
  const lines = [];
  if (flaky.length) lines.push(`${flaky.length} flaky suite(s) (failed once, passed when run again): ${flaky.join(", ")}`);
  lines.push(failed.length ? `${failed.length} suite(s) failed` : "All suites passed");
  const row = (f, what) => `| \`${f}\` | ${what} |`;
  const md = flaky.length || failed.length ? ["| Suite | Result |", "| --- | --- |", ...failed.map(f => row(f, "failed")), ...flaky.map(f => row(f, "flaky: failed once, passed when run again"))].join("\n") + "\n" : "";
  return { text: "\n" + lines.join("\n"), md };
}

/** Runs each file n times in a row with run(f, k) → bool (k = 1…n; never retried) → [{f, runs, fails: [k]}], in file
 * order. onRun(f, k, ok), when given, is told each result as it comes. */
function runRepeated(files, run, n, onRun = () => {}) {
  const reps = Math.max(1, Math.floor(Number(n)) || 1);
  return files.map(f => {
    const fails = [];
    for (let k = 1; k <= reps; k++) { const ok = run(f, k); onRun(f, k, ok); if (!ok) fails.push(k); }
    return { f, runs: reps, fails };
  });
}

/** The closing lines of a --repeat run: each suite that failed in any repetition, how often and in which runs (the
 * likeliest flakes first), and the Markdown for the CI job summary ("" when every run passed). → {text, md, failed: [f]}. */
function repeatReport(res, stress = 0) {
  const bad = res.filter(r => r.fails.length).sort((a, b) => b.fails.length - a.fails.length || (a.f < b.f ? -1 : 1));
  const runs = res.reduce((t, r) => t + r.runs, 0), how = stress ? ` with ${stress} busy worker(s)` : "";
  const lines = [`${res.length} suite(s), ${runs} run(s)${how}`];
  for (const r of bad) lines.push(`${r.fails.length === r.runs ? "FAILED" : "FLAKY "}  ${r.f}  failed ${r.fails.length} of ${r.runs} (run ${r.fails.join(", ")})`);
  lines.push(bad.length ? `${bad.length} suite(s) failed in at least one run` : "No suite failed in any run");
  const md = bad.length ? ["| Suite | Failed runs |", "| --- | --- |", ...bad.map(r => `| \`${r.f}\` | ${r.fails.length} of ${r.runs} |`)].join("\n") + "\n" : "";
  return { text: "\n" + lines.join("\n"), md, failed: bad.map(r => r.f) };
}

/** Starts w busy processes (each spins a CPU core until stopped; spawn is child_process.spawn or a stand-in) → stop(), which
 * kills them; they are also killed when this process exits. w ≤ 0 starts none. */
function startStress(w, spawn = require("node:child_process").spawn) {
  const kids = [];
  for (let i = 0; i < Math.max(0, Math.floor(Number(w)) || 0); i++) kids.push(spawn(process.execPath, ["-e", "for(;;){}"], { stdio: "ignore" }));
  let stopped = false;
  const stop = () => { if (stopped) return; stopped = true; for (const k of kids) try { k.kill("SIGKILL"); } catch (e) { /* already gone */ } };
  process.once("exit", stop);
  return Object.assign(stop, { count: kids.length });
}

module.exports = { runAll, report, runRepeated, repeatReport, startStress };
