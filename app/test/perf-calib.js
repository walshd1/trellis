/* Load-aware budgets for the timing checks in the smoke and unit suites (EDG-PERF, W12N-PERF, W12U-10, PP-13, W13I-08).
 * Used by: edgeless.smoke.js, csl-citations.smoke.js, wave12-ui.smoke.js, peer-proto.test.js, ics-recurrence.test.js.
 *
 * Why: a fixed millisecond ceiling fails whenever the test machine is busy (parallel shards, other builds), and simply
 * raising it would stop catching real regressions on an idle machine. Instead each timing check runs a fixed reference
 * workload in the same process (the page for browser checks, Node for unit checks) right next to the measurement, and
 * compares it with the time that workload takes on an idle reference machine. The ratio is the "slowness" of the moment:
 *   budget = nominal budget × slowness, slowness = clamp(calibration ms / reference ms, 1, MAX_SLOWNESS).
 * On an idle machine slowness is 1 and the nominal budget applies unchanged, so a regression still fails; on a loaded
 * machine both the measurement and the calibration slow down together. The clamp keeps a broken machine (or a
 * pathological regression that also slows the calibration) from stretching the budget without limit.
 * The reference numbers are typical medians on the 4-core container these suites run in when it is quiet (best runs
 * were about 20% faster): a quiet machine sits at a slowness near 1.
 */
"use strict";

/** Upper bound on the slowness factor: beyond this the machine is too busy for any timing check to mean anything. */
const MAX_SLOWNESS = 6;
/** Quiet-machine time of BROWSER_WORK and of nodeWork() (ms, typical median). */
const REF_BROWSER_MS = 50;
const REF_NODE_MS = 18;

/** The page-side reference workload: object churn, sort, JSON round trip and a DOM build with a forced layout.
 *  Returns its duration in ms. Kept as a string so it can run through page.evaluate in any suite. */
const BROWSER_WORK = `(() => {
  const t0 = performance.now();
  const a = []; for (let i = 0; i < 30000; i++) a.push({ id: "k" + ((i * 7919) % 30000), n: (i * 2654435761) % 1000, s: "item " + i });
  a.sort((x, y) => x.n - y.n || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  JSON.parse(JSON.stringify(a)).length;
  const host = document.createElement("div"); host.style.cssText = "position:absolute;left:-99999px;top:0;width:800px";
  let html = ""; for (let i = 0; i < 1500; i++) html += '<div class="cal-row"><span>' + i + '</span><b>row ' + i + '</b></div>';
  host.innerHTML = html; document.body.appendChild(host); host.getBoundingClientRect(); host.offsetHeight; host.remove();
  return performance.now() - t0;
})()`;

/** The Node-side reference workload (same shape, no DOM): returns its duration in ms. */
function nodeWork() {
  const t0 = process.hrtime.bigint();
  const a = []; for (let i = 0; i < 20000; i++) a.push({ id: "k" + ((i * 7919) % 20000), n: (i * 2654435761) % 1000, s: "item " + i });
  a.sort((x, y) => x.n - y.n || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  JSON.parse(JSON.stringify(a));
  const buf = Buffer.alloc(1 << 20); for (let i = 0; i < buf.length; i += 64) buf[i] = i & 255;
  require("node:crypto").createHash("sha256").update(buf).digest();
  return Number(process.hrtime.bigint() - t0) / 1e6;
}

/** Median of a list of numbers. */
const median = xs => { const s = xs.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const clamp = x => Math.min(MAX_SLOWNESS, Math.max(1, x));

/** Slowness of the page's machine right now: median of `runs` calibration runs in the page (a Playwright Page). */
async function pageSlowness(page, runs = 3) {
  const ms = []; for (let i = 0; i < runs; i++) ms.push(await page.evaluate(BROWSER_WORK));
  return { factor: clamp(median(ms) / REF_BROWSER_MS), ms: median(ms) };
}

/** Slowness of this Node process right now: median of `runs` calibration runs. */
function nodeSlowness(runs = 5) {
  nodeWork(); // warm the JIT so the first sample doesn't count compile time
  const ms = []; for (let i = 0; i < runs; i++) ms.push(nodeWork());
  return { factor: clamp(median(ms) / REF_NODE_MS), ms: median(ms) };
}

/** Run `measure` (async, returns {..}) between two calibrations and return its result plus the larger slowness of the
 *  two, so a burst of load during the measurement is seen by at least one of them. */
async function aroundPage(page, measure) {
  const before = await pageSlowness(page); const r = await measure(); const after = await pageSlowness(page);
  return { r, slow: before.factor >= after.factor ? before : after };
}

/** A budget scaled by a slowness ({factor}) and a label for the log, e.g. "600 ms × 1.8 = 1080 ms". */
const budget = (nominal, slow) => ({ ms: nominal * slow.factor, label: `${nominal} ms × ${slow.factor.toFixed(2)} = ${Math.round(nominal * slow.factor)} ms` });

module.exports = { MAX_SLOWNESS, REF_BROWSER_MS, REF_NODE_MS, BROWSER_WORK, nodeWork, median, pageSlowness, nodeSlowness, aroundPage, budget };
