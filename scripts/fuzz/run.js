#!/usr/bin/env node
/* Trellis fuzzer runner (docs/testing-fuzz.md). Seeded mutation fuzzing of the code that reads untrusted input: importers,
 * parsers, the sync merge, roster and device crypto, the Markdown sanitiser (in Chromium) and the sync server's endpoints.
 *
 *   node scripts/fuzz/run.js [--target=a,b] [--seed=n] [--iterations=n] [--timeout=ms] [--save] [--only=i] [--list]
 *   node scripts/fuzz/run.js --ci          the short deterministic mode (app/test/fuzz.test.js): regression fixtures, then a
 *                                          fixed-seed run of each Node target's `ci` iterations (browser target skipped
 *                                          unless --browser; app/test/fuzz-sanitizer.smoke.js runs it)
 *   node scripts/fuzz/run.js --long        20 000 iterations per target with a seed from the clock (printed), saving finds
 *   --fixtures-only                        only replay scripts/fuzz/corpus/<target>/*.json (each must pass now)
 *   --only=i                               rebuild iteration i of --seed / --target, print it and run it once
 *   --slow=ms                              report an input that takes longer as Slow (default 2500; 0 in --ci)
 *   --save                                 write each new failure, minimised, to scripts/fuzz/corpus/<target>/<hash>.json
 *   --seconds=s                            a time budget per target: keep running chunks of iterations (numbered on from
 *                                          0, so any of them replays with --seed and --only) until s seconds have gone by
 *   --no-browser                           leave out the browser targets (sanitizer, settings-file) when no --target is given
 *   --browser-only                         only the browser targets (the nightly workflow's second step) when no --target is given
 *   --list                                 print the target names (those the other options pick) and stop
 *   --out=dir                              also write every failure (input, signature, reproduce line) to dir/<target>-<iter>.json
 *                                          (the nightly workflow uploads that directory)
 * The environment can set the same things (the command line wins): FUZZ_SEED, FUZZ_ITERATIONS, FUZZ_SECONDS, FUZZ_TARGETS
 * (comma-separated), FUZZ_TIMEOUT (ms), FUZZ_OUT.
 *
 * Each Node target runs in a worker thread that beats a shared counter before each input; an input that does not finish
 * within --timeout (default 5000 ms) is a hang: the worker is stopped and the run goes on from the next input.
 * Exit status 1 when anything failed. Tests: app/test/fuzz.test.js, app/test/fuzz-sanitizer.smoke.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Worker } = require("node:worker_threads");
const E = require("./lib/engine.js");

const ENV = { seed: "FUZZ_SEED", iterations: "FUZZ_ITERATIONS", seconds: "FUZZ_SECONDS", target: "FUZZ_TARGETS", timeout: "FUZZ_TIMEOUT", out: "FUZZ_OUT" };
const args = Object.fromEntries(Object.entries(ENV).filter(([, v]) => process.env[v]).map(([k, v]) => [k, process.env[v]]));
Object.assign(args, Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true]; })));
const CI = !!args.ci, LONG = !!args.long;
const SEED = args.seed != null ? String(args.seed) : LONG ? String(Date.now() % 1e9) : "1";
const TIMEOUT = +(args.timeout || 5000);
const SLOW = args.slow != null ? +args.slow : CI ? 0 : 2500; // CI: hangs only (timing on a shared machine is noisy)
const CORPUS = path.join(__dirname, "corpus");
const BROWSER = new Set(["sanitizer", "settings-file"]);

const SECONDS = args.seconds != null ? +args.seconds : 0;
const OUT = args.out ? path.resolve(String(args.out)) : null;
/** The command that replays a failure: its fixture, or its seed and iteration. */
const reproduce = (name, f) => (f.file ? `node scripts/fuzz/run.js --target=${name} --fixtures-only` : `node scripts/fuzz/run.js --target=${name} --seed=${SEED} --only=${f.iter}`);
/** Write one failure to the --out directory (the nightly workflow's artifact) → its path. */
function dump(name, f) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${name}-${f.file ? path.basename(f.file, ".json") : f.iter}.json`);
  fs.writeFileSync(file, JSON.stringify({ target: name, seed: SEED, iter: f.iter, fixture: f.file || null, sig: f.fail.sig, message: f.fail.message, stack: f.fail.stack || "", reproduce: reproduce(name, f), input: f.input }, null, 1) + "\n");
  return file;
}
/** Fresh iterations of a target: a fixed count, or (--seconds) chunks of its CI count until the time budget is spent. */
async function fresh(name, t, run) {
  const n = itersFor(t, SECONDS ? "ci" : null);
  if (!SECONDS) return run(name, { from: 0, to: n });
  const t0 = Date.now(), all = { ran: 0, fails: [] }, seen = new Set();
  for (let from = 0; Date.now() - t0 < SECONDS * 1000; from += n) {
    const r = await run(name, { from, to: from + n });
    all.ran += r.ran;
    for (const f of r.fails) if (!seen.has(f.fail.sig)) { seen.add(f.fail.sig); all.fails.push(f); }
  }
  return all;
}
/** Iterations for a target in this mode (or in the mode named: "ci", the chunk size of a --seconds run). */
const itersFor = (t, mode) => (args.iterations != null ? +args.iterations : CI || mode === "ci" ? (t.ci || 200) : LONG ? 20000 : 2000);

/** The regression fixtures of a target: [{file, input}]. */
function fixturesOf(name) {
  const dir = path.join(CORPUS, name);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort().map(f => ({ file: path.join(name, f), ...JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) }));
}

/** Save a new failure as a fixture (minimised input, its signature and how it was found). */
function save(name, f, input, iter) {
  const dir = path.join(CORPUS, name); fs.mkdirSync(dir, { recursive: true });
  const id = crypto.createHash("sha256").update(f.sig).digest("hex").slice(0, 12);
  const file = path.join(dir, id + ".json");
  if (fs.existsSync(file)) return file;
  fs.writeFileSync(file, JSON.stringify({ target: name, sig: f.sig, found: { seed: SEED, iter }, note: "", input }, null, 1) + "\n");
  return file;
}

/** Run iterations (or fixtures) of a Node target in worker threads with the hang watchdog. → {ran, fails: [{iter, file, fail, input}]} */
function runWorkers(name, { from, to, fixtures }) {
  return new Promise(resolve => {
    const fails = []; let ran = 0;
    const start = (at) => {
      const shared = new SharedArrayBuffer(8), s = new Int32Array(shared);
      const w = new Worker(path.join(__dirname, "lib", "worker.js"), { workerData: { target: name, seed: SEED, from: fixtures ? 0 : at, to, fixtures: fixtures && fixtures.slice(at), shared, minimise: !fixtures, slowMs: SLOW }, resourceLimits: { maxOldGenerationSizeMb: 1024, stackSizeMb: 4 } });
      let last = -1, since = Date.now(), finished = false;
      const dog = setInterval(() => {
        const b = Atomics.load(s, 1);
        if (b !== last) { last = b; since = Date.now(); return; }
        if (Date.now() - since < TIMEOUT) return;
        clearInterval(dog); finished = true;
        const i = Atomics.load(s, 0) + (fixtures ? at : 0);
        w.terminate(); ran += i - at + 1; // the inputs this worker finished, and the one that hung
        const input = fixtures ? fixtures[i].input : E.encode(E.makeInput(E.loadTarget(name), SEED, i));
        fails.push({ iter: i, file: fixtures && fixtures[i].file, fail: { sig: `Hang: no answer within ${TIMEOUT} ms`, name: "Hang", message: `input ${i} did not finish within ${TIMEOUT} ms` }, input });
        if (i + 1 < (fixtures ? fixtures.length : to)) start(i + 1); else resolve({ ran, fails });
      }, 50);
      w.on("message", m => {
        if (m.type === "fail") fails.push(Object.assign(m, { iter: m.iter + (fixtures ? at : 0) }));
        else if (m.type === "error") { fails.push({ iter: -1, fail: { sig: "Runner: " + m.error.split("\n")[0], name: "Runner", message: m.error } }); }
        else if (m.type === "done") ran += m.ran;
      });
      w.on("exit", () => { if (finished) return; finished = true; clearInterval(dog); resolve({ ran, fails }); });
      w.on("error", e => fails.push({ iter: Atomics.load(s, 0), fail: { sig: "Crash: " + String(e.message).split("\n")[0], name: "Crash", message: String(e.stack || e) } }));
    };
    if (fixtures && !fixtures.length) return resolve({ ran: 0, fails });
    start(fixtures ? 0 : from);
  });
}

/** Run a "main" target (server, browser) in this thread: setup, each input with a timeout, teardown. */
async function runMain(name, { from, to, fixtures }) {
  const t = E.loadTarget(name), fails = [], seen = new Set();
  let ran = 0;
  await t.setup({ args });
  try {
    const list = fixtures ? fixtures.map((f, i) => [i, () => E.decode(f.input), f.file]) : Array.from({ length: to - from }, (_, k) => [from + k, () => E.makeInput(t, SEED, from + k)]);
    if (t.runBatch && !fixtures) { // the browser target runs inputs in batches inside the page
      for (const f of await t.runBatch(list.map(([i, mk]) => [i, mk()]))) if (!seen.has(f.fail.sig)) { seen.add(f.fail.sig); fails.push(f); }
      ran = list.length;
    } else for (const [i, mk, file] of list) {
      const input = mk();
      let timer;
      const r = await Promise.race([E.runOne(t, input), new Promise(res => { timer = setTimeout(() => res({ sig: `Hang: no answer within ${t.timeoutMs || TIMEOUT} ms`, name: "Hang", message: "timed out" }), t.timeoutMs || TIMEOUT); })]);
      clearTimeout(timer); ran++;
      if (r && !seen.has(r.sig)) { seen.add(r.sig); fails.push({ iter: i, file, fail: r, input: E.encode(input) }); }
    }
  } finally { await t.teardown(); }
  return { ran, fails };
}

(async () => {
  const noBrowser = (CI && !args.browser) || args["no-browser"]; // --no-browser: every Node target (the nightly job runs the browser ones on their own)
  const names = args.target ? String(args.target).split(",") : E.TARGETS.filter(n => (args["browser-only"] ? BROWSER.has(n) : !(noBrowser && BROWSER.has(n))));
  if (args.list) { console.log(names.join("\n")); return; } // every target, or the ones --target / --no-browser / --browser-only pick
  if (args.only != null) { // reproduce one input
    const t = E.loadTarget(names[0]); const input = E.makeInput(t, SEED, +args.only);
    console.log(JSON.stringify(E.encode(input)).slice(0, 4000));
    if (t.setup) await t.setup({ args });
    const r = await E.runOne(t, input); if (t.teardown) await t.teardown();
    console.log(r ? "FAIL " + r.sig + "\n" + r.stack : "ok"); process.exit(r ? 1 : 0);
  }
  console.log(`fuzz: seed ${SEED}, ${CI ? "ci" : LONG ? "long" : "default"} mode, timeout ${TIMEOUT} ms${SECONDS ? `, ${SECONDS} s per target` : ""}`);
  let bad = 0; const t0 = Date.now();
  for (const name of names) {
    if (!E.TARGETS.includes(name)) { console.log(`unknown target ${name} (try --list)`); process.exit(2); }
    const t1 = Date.now(), t = E.loadTarget(name), run = t.mode === "main" ? runMain : runWorkers;
    const fx = fixturesOf(name);
    const reg = await run(name, { fixtures: fx });
    const got = args["fixtures-only"] ? { ran: 0, fails: [] } : await fresh(name, t, run);
    const all = reg.fails.concat(got.fails);
    console.log(`${all.length ? "FAIL" : "ok  "}  ${name.padEnd(15)} ${String(fx.length).padStart(3)} fixtures, ${String(got.ran).padStart(6)} inputs, ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    for (const f of all) {
      bad++;
      console.log(`      ${f.file ? "fixture " + f.file : "iteration " + f.iter}: ${f.fail.sig}\n        ${String(f.fail.message).slice(0, 300)}`);
      if (f.fail.stack) console.log("        " + f.fail.stack.split("\n").slice(1, 4).map(s => s.trim()).join("\n        "));
      if (args.save && !f.file && f.input !== undefined) console.log("        saved " + path.relative(process.cwd(), save(name, f.fail, f.input, f.iter)));
      else if (!f.file) console.log(`        reproduce: ${reproduce(name, f)}`);
      if (OUT) console.log("        written to " + dump(name, f));
    }
  }
  console.log(`fuzz: ${bad ? bad + " failure(s)" : "no failures"} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
