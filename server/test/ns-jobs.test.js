"use strict";
/**
 * The integrations' scheduler helper (src/ns-jobs.js, clean code audit EXT-04 step 2): which libraries a pass covers,
 * the cluster filter, the on/off switch, the timer and its log line. Run: node --test test/ns-jobs.test.js
 *   NSJ-01  the libraries: the hashed tokens, else the hashes of the plain tokens; a library that moved to another node
 *           (config.nsActive false) is skipped without a log line
 *   NSJ-02  enabled() false: tick answers {skipped: true} without a pass, and start sets no timer
 *   NSJ-03  one library's failure is logged and the other libraries still run; idle() waits for the work in flight
 *   NSJ-04  start runs a pass on the timer, logs a pass that fails, and stop ends the passes
 * The integration suites (qa-nextcloud, qb-workspace, qc-omniproject, qd-notify, wave10-int, w13-imap) cover the five
 * modules that use it.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createNsJob, nsLibraries } = require("../src/ns-jobs");
const { sha256 } = require("../src/store");

const fakeLogger = () => { const lines = []; return { lines, warn: (msg, o) => lines.push(msg), info() {}, error: (msg) => lines.push(msg) }; };
const until = async (cond, ms = 2000) => { const end = Date.now() + ms; while (!cond()) { if (Date.now() > end) throw new Error("timed out"); await new Promise(r => setImmediate(r)); } };

test("NSJ-01 the libraries a pass covers, and the cluster filter", async () => {
  assert.deepEqual(nsLibraries({ tokenHashes: ["a", "b"], tokens: ["x"] }), ["a", "b"]);
  assert.deepEqual(nsLibraries({ tokens: ["x", "y"] }), [sha256("x"), sha256("y")]);
  assert.deepEqual(nsLibraries({}), []);
  const logger = fakeLogger(), seen = [];
  const config = { tokenHashes: ["a", "b", "c"], nsActive: ns => ns !== "b" };
  const job = createNsJob({ name: "t", config, logger, pass: async (each, now) => { await each(async ns => { seen.push(ns); }); return { now }; } });
  const now = new Date(5);
  assert.deepEqual(await job.tick(now), { now });
  assert.deepEqual(seen.sort(), ["a", "c"]);
  assert.deepEqual(logger.lines, [], "a moved library is skipped quietly");
});

test("NSJ-02 a job that is off neither runs nor starts", async () => {
  let ran = 0;
  const job = createNsJob({ name: "t", config: { tokenHashes: ["a"] }, enabled: () => false, pass: async () => { ran++; return {}; } });
  assert.deepEqual(await job.tick(), { skipped: true });
  const set = global.setInterval; let timers = 0;
  global.setInterval = (...a) => { timers++; return set(...a); };
  try { job.start(10); } finally { global.setInterval = set; }
  job.stop();
  assert.equal(ran, 0); assert.equal(timers, 0);
});

test("NSJ-03 one library's failure stays its own", async () => {
  const logger = fakeLogger(), done = [];
  let release; const slow = new Promise(r => { release = r; });
  const job = createNsJob({ name: "t", config: { tokenHashes: ["bad", "ok", "slow"] }, logger, pass: async each => {
    await each(async ns => { if (ns === "bad") throw new Error("boom"); if (ns === "slow") await slow; done.push(ns); });
    return {};
  } });
  const pass = job.tick();
  await until(() => done.includes("ok"));
  let idle = false; const waiting = job.idle().then(() => { idle = true; });
  await new Promise(r => setImmediate(r));
  assert.equal(idle, false, "idle waits for the slow library");
  release(); await pass; await waiting;
  assert.deepEqual(done.sort(), ["ok", "slow"]);
  assert.ok(logger.lines.some(l => /t pass failed for a library/.test(l)));
});

test("NSJ-04 the timer runs passes, logs a failed pass, and stops", async () => {
  const logger = fakeLogger(); let passes = 0;
  const job = createNsJob({ name: "tj", config: { tokenHashes: [] }, logger, pass: async () => { passes++; throw new Error("down"); } });
  job.start(5); job.start(5); // a second start is a no-op
  try { await until(() => passes >= 2); } finally { job.stop(); }
  assert.ok(logger.lines.some(l => l === "tj scheduler pass failed"));
  const after = passes;
  await new Promise(r => setTimeout(r, 30));
  assert.ok(passes <= after + 1, "no passes after stop");
});
