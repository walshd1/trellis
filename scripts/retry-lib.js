// The retry rule of scripts/run-tests.js: a suite that fails is run once more when retry(f) says so. Failing twice is a
// failure; failing then passing is "flaky": the run passes, and the suite is named in the log and the job summary so the
// intermittent failure stays visible. Exposes {runAll, report}.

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

module.exports = { runAll, report };
