"use strict";
/**
 * The scheduler of an integration (clean code audit EXT-04 step 2): one list of libraries, one runner, one timer instead
 * of a copy in every module. createNsJob({name, config, logger, clock, pass, enabled}) → {tick, start, stop, idle}:
 *  - tick(now = clock()): pass(each, now) → its result, or {skipped: true} while enabled() is false. pass calls
 *    each(async ns => …) to run its work for every library, each on its own (src/ns-runner.js: at most
 *    SCHEDULER_CONCURRENCY at once, one library holds its slot for at most SCHEDULER_BUDGET_MS).
 *  - The libraries are nsLibraries(config): the hashed tokens (or the hashes of the plain tokens), and on a cluster node
 *    only those it serves now (config.nsActive). A library that moved away is skipped here, without a log line; the
 *    guard in store.nsDir stays as the second layer.
 *  - start(ms = TICK_MS): a pass every ms (the timer does not hold the process open); a pass that fails is logged at
 *    warn level. stop(): no more passes. idle(): every library's work in flight has finished (tests, shutdown).
 *
 * Loaded by: src/integrations.js, int-nextcloud.js, int-omniproject.js, int-ws.js, push-hooks.js; src/imap-watch.js uses
 * nsLibraries only (its watchers run on their own loops).
 * Tests: server/test/ns-jobs.test.js (NSJ-01 to NSJ-04) and the suites of those modules.
 */
const { sha256 } = require("./store");
const { createNsRunner } = require("./ns-runner");

const SCHEDULER_CONCURRENCY = 8; // libraries at work at once in one pass
const SCHEDULER_BUDGET_MS = 120000; // how long one library holds its slot before its work goes on in the background
const TICK_MS = 60000; // one pass a minute

/** The libraries this node runs background work for: every configured library, less those that moved to another node. */
function nsLibraries(config) {
  return (config.tokenHashes || (config.tokens || []).map(sha256)).filter(ns => !config.nsActive || config.nsActive(ns));
}

/** @param {{name: string, config: any, logger?: any, clock?: () => Date, pass: (each: (fn: (ns: string) => Promise<void>) => Promise<void>, now: Date) => Promise<any>, enabled?: () => boolean}} o */
function createNsJob({ name, config, logger = null, clock = () => new Date(), pass, enabled = () => true }) {
  const runner = createNsRunner({ concurrency: SCHEDULER_CONCURRENCY, budgetMs: SCHEDULER_BUDGET_MS, logger, name });
  // a library whose owner cut everything off (src/access-watch.js cutOff) sends nothing out until they resume it; w10i (push
  // reminders to the owner's own devices) goes on and holds back its webhooks itself
  const skip = async ns => name !== "w10i" && !!config.outPaused && await config.outPaused(ns);
  const each = fn => runner.run(nsLibraries(config), async ns => { if (!(await skip(ns))) await fn(ns); });
  async function tick(now = clock()) { return enabled() ? pass(each, now) : { skipped: true }; }
  let timer = null;
  const failed = e => { if (logger && logger.warn) logger.warn(name + " scheduler pass failed", { err: String((e && e.message) || e).slice(0, 300) }); };
  function start(ms = TICK_MS) { if (!timer && enabled()) { timer = setInterval(() => { tick().catch(failed); }, ms); if (timer.unref) timer.unref(); } }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { tick, start, stop, idle: runner.idle };
}

module.exports = { createNsJob, nsLibraries, SCHEDULER_CONCURRENCY, SCHEDULER_BUDGET_MS, TICK_MS };
