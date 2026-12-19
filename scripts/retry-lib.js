// The retry rule of scripts/run-tests.js: a suite that fails is run once more when retry(f) says so. Failing twice is a
// failure; failing then passing is "flaky": the run passes, and the suite is named in the log and the job summary so the
// intermittent failure stays visible. Exposes {runAll, report, runRepeated, repeatReport, startStress}.
// The flake finder (run-tests.js --repeat=N, --stress[=W]): runRepeated runs every suite N times with no retry and
// repeatReport names each suite that failed in any of them; startStress keeps W busy processes running meanwhile, so the
// suites run on a contended CPU (the condition a fixed sleep that is just long enough on an idle machine fails under).
// The known-flaky list (app/test/known-flaky.json, loadKnown / checkKnown): suites known to fail now and then, each with a
// reason and an expiry date at most 90 days ahead; checkKnown reports an entry past its date (tested by RTY-09 against the
// checked-in list, so an expired entry fails the tooling tests until it is fixed or renewed). A run with more flaky suites
// than the list's cap fails (report → overCap): flakes are seen, never allowed to pile up. Exposes also {loadKnown,
// checkKnown, MAX_DAYS}.

/** Runs each file with run(f, attempt) → bool (attempt 1 or 2); → {failed: [f], flaky: [f]}. */
function runAll(files, run, retry = () => false) {
  const failed = [], flaky = [];
  for (const f of files) {
    if (run(f, 1)) continue;
    if (retry(f) && run(f, 2)) flaky.push(f); else failed.push(f);
  }
  return { failed, flaky };
}

const MAX_DAYS = 90, DEFAULT_CAP = 3;
/** The known-flaky list from file (JSON {cap, entries: [{suite, until: "YYYY-MM-DD", why}]}) → {cap, entries, known:
 *  Map suite → entry}. A missing file is an empty list with the default cap; a file that does not parse throws. */
function loadKnown(file, read = f => require("node:fs").readFileSync(f, "utf8")) {
  let j; try { j = JSON.parse(read(file)); } catch (e) { if (e && e.code === "ENOENT") j = {}; else throw e; }
  const entries = Array.isArray(j.entries) ? j.entries : [];
  return { cap: Number.isInteger(j.cap) && j.cap >= 0 ? j.cap : DEFAULT_CAP, entries, known: new Map(entries.map(e => [e && e.suite, e])) };
}
/** The problems of a known-flaky list on day today ("YYYY-MM-DD"); exists(suite) says whether the suite file is there. → [text] */
function checkKnown(list, today, exists = () => true) {
  const out = [], seen = new Set(), day = d => Date.parse(d + "T00:00:00Z") / 86400000, t = day(today);
  for (const e of list.entries) {
    const name = e && typeof e.suite === "string" ? e.suite : "";
    if (!/^[\w.-]+\.(smoke|test)\.js$/.test(name)) { out.push(`an entry without a suite file name: ${JSON.stringify(e)}`); continue; }
    if (seen.has(name)) out.push(`${name} is listed twice`); seen.add(name);
    if (!exists(name)) out.push(`${name} is listed but no such suite exists`);
    if (!e.why || typeof e.why !== "string" || !e.why.trim()) out.push(`${name} has no reason (why)`);
    const u = typeof e.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.until) ? day(e.until) : NaN;
    if (!Number.isFinite(u)) out.push(`${name} has no expiry date (until: YYYY-MM-DD)`);
    else if (u < t) out.push(`${name} expired on ${e.until}: fix the suite and remove the entry, or renew it with a new reason`);
    else if (u - t > MAX_DAYS) out.push(`${name} expires on ${e.until}, more than ${MAX_DAYS} days ahead`);
  }
  return out;
}
/** The closing lines of a run, and the Markdown for the CI job summary ("" when nothing was flaky or failed). With the
 *  known-flaky list (loadKnown), each flaky suite says whether it is on it, and overCap is true when more suites were
 *  flaky than its cap (the run then fails). → {text, md, overCap} */
function report({ failed, flaky }, list = null) {
  const lines = [], known = list ? list.known : new Map();
  const what = f => (known.has(f) ? `known flaky until ${known.get(f).until}` : list ? "not on the known-flaky list" : "");
  const overCap = !!list && flaky.length > list.cap;
  if (flaky.length) lines.push(`${flaky.length} flaky suite(s) (failed once, passed when run again): ${flaky.map(f => (list ? `${f} (${what(f)})` : f)).join(", ")}`);
  if (overCap) lines.push(`more flaky suites than the cap of ${list.cap} (app/test/known-flaky.json): the run fails`);
  lines.push(failed.length ? `${failed.length} suite(s) failed` : overCap ? "Too many flaky suites" : "All suites passed");
  const row = (f, w) => `| \`${f}\` | ${w} |`;
  const md = flaky.length || failed.length ? ["| Suite | Result |", "| --- | --- |", ...failed.map(f => row(f, "failed")), ...flaky.map(f => row(f, "flaky: failed once, passed when run again" + (list ? "; " + what(f) : "")))].join("\n") + "\n" : "";
  return { text: "\n" + lines.join("\n"), md, overCap };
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

module.exports = { runAll, report, runRepeated, repeatReport, startStress, loadKnown, checkKnown, MAX_DAYS };
