/* The fuzz worker thread (docs/testing-fuzz.md "How it works"): runs a range of iterations (or a list of fixture inputs) of one
 * target, beating a shared counter before every input so the runner (scripts/fuzz/run.js) can stop it when an input hangs.
 * workerData: {target, seed, from, to, fixtures?: [{file, input}], shared: SharedArrayBuffer (Int32 [iteration, beats]), minimise,
 * slowMs? (an input that takes longer is reported as Slow)}.
 * Messages to the runner: {type: "fail", iter, file?, fail, input (encoded, minimised)}, {type: "done", ran}.
 * Node only (scripts/fuzz). Tests: app/test/fuzz.test.js. */
"use strict";
const { parentPort, workerData } = require("node:worker_threads");
const E = require("./engine.js");

(async () => {
  const { target, seed, from, to, fixtures, shared, minimise, slowMs } = workerData;
  const s = new Int32Array(shared);
  const beat = () => Atomics.add(s, 1, 1);
  const t = E.loadTarget(target);
  if (t.setup) await t.setup();
  const seen = new Set();
  let ran = 0;
  const one = async (iter, input, file, maxMs) => {
    Atomics.store(s, 0, iter); beat();
    const t0 = Date.now();
    let f = await E.runOne(t, input); ran++;
    const ms = Date.now() - t0;
    const lim = maxMs || slowMs; // a fixture may carry its own limit (a Slow find: e.g. 1000 ms)
    if (!f && lim && ms > lim) f = { sig: `Slow: over ${lim} ms`, name: "Slow", message: `input ${iter} took ${ms} ms (quadratic work on a crafted input?)`, stack: "" };
    if (!f || seen.has(f.sig)) return;
    seen.add(f.sig);
    const min = minimise && !file && f.name !== "Slow" ? await E.minimise(t, input, f.sig, beat) : input;
    parentPort.postMessage({ type: "fail", iter, file, fail: f, input: E.encode(min) });
  };
  if (fixtures) for (let i = 0; i < fixtures.length; i++) await one(i, E.decode(fixtures[i].input), fixtures[i].file, fixtures[i].maxMs);
  else for (let i = from; i < to; i++) {
    let input;
    try { input = E.makeInput(t, seed, i); } catch (e) { // a generator that calls app code (a writer) and throws: a failure of this input, not of the run
      const f = { sig: "Generate: " + E.signature(e), name: "Generate", message: String(e && e.message || e).slice(0, 500), stack: String(e && e.stack || "").split("\n").slice(0, 8).join("\n") };
      if (!seen.has(f.sig)) { seen.add(f.sig); parentPort.postMessage({ type: "fail", iter: i, fail: f }); }
      continue;
    }
    await one(i, input);
  }
  if (t.teardown) await t.teardown();
  parentPort.postMessage({ type: "done", ran });
})().catch(e => parentPort.postMessage({ type: "error", error: String(e && e.stack || e) }));
