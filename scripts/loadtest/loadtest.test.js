"use strict";
/**
 * Tests of the load-test tool (scripts/loadtest/): histogram percentiles and merging, the open-loop scheduler's rate
 * and burst profile, and an end-to-end distributed run (an aggregator and two workers) against a real sync node.
 * Run: node --test scripts/loadtest/loadtest.test.js (needs the server's dependencies, like server/test).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const L = require("./lib");
const { run, aggregate, parseArgs, loadTokens } = require("./loadtest");
const { startTopology } = require("./bench");

test("LT-01 histogram: percentiles within 1 %, merge adds counts", () => {
  const a = L.newStat(), b = L.newStat();
  for (let i = 1; i <= 1000; i++) L.record(i % 2 ? a : b, i, 200, null);
  L.record(b, 5, 503, "http_503");
  const m = L.mergeStat(L.mergeStat(L.newStat(), a), b);
  assert.equal(m.n, 1001); assert.equal(m.ok, 1000); assert.equal(m.status[503], 1); assert.equal(m.errors.http_503, 1);
  for (const [q, want] of [[0.5, 500], [0.9, 900], [0.99, 990]]) { const got = L.quantile(m, q); assert.ok(Math.abs(got - want) / want < 0.012, q + ": " + got); }
  assert.equal(L.quantile(m, 1), 1000);
  const rows = L.summarize({ x: m }, 10);
  assert.equal(rows.x.perSec, 100.1); assert.ok(L.formatTable(rows).includes("x"));
});

test("LT-02 open loop: arrivals follow the clock, a burst profile multiplies them, the in-flight cap drops", async () => {
  const due = [];
  const r = await L.openLoop({ rate: 200, seconds: 0.5, arrive: async (k, d) => { due.push(d); await new Promise(x => setTimeout(x, 20)); } });
  assert.ok(r.arrivals >= 95 && r.arrivals <= 101, String(r.arrivals)); assert.equal(r.dropped, 0);
  assert.ok(due[50] - due[0] > 240 && due[50] - due[0] < 260, "arrival 50 is due 250 ms after the first");
  const b = await L.openLoop({ rate: 100, seconds: 0.4, profile: t => (t < 0.2 ? 4 : 1), arrive: async () => {} });
  assert.ok(b.arrivals >= 95 && b.arrivals <= 102, String(b.arrivals)); // 0.2 s × 400/s + 0.2 s × 100/s
  const c = await L.openLoop({ rate: 1000, seconds: 0.2, maxInFlight: 5, arrive: () => new Promise(x => setTimeout(x, 300)) });
  assert.equal(c.arrivals - c.dropped, 5);
});

test("LT-03 tokens: pattern, file and slices", () => {
  assert.deepEqual(loadTokens(parseArgs(["--token-pattern", "t-{i}-x", "--libraries", "3", "--pad", "2"])), ["t-01-x", "t-02-x", "t-03-x"]);
  const f = path.join(os.tmpdir(), "lt-tokens-" + process.pid); fs.writeFileSync(f, "a\nb\n\nc\nd\n");
  try { assert.deepEqual(loadTokens(parseArgs(["--tokens-file", f, "--slice", "1/2"])), ["b", "d"]); } finally { fs.rmSync(f); }
  assert.throws(() => loadTokens({}), /tokens-file/);
});

test("LT-04 distributed run against a real node: two workers, one aggregator, steady and SSE", { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lt-"));
  const tokens = Array.from({ length: 20 }, (_, i) => "loadtest-library-" + i + "-" + crypto.randomBytes(8).toString("hex"));
  const topo = await startTopology("node", dir, tokens);
  try {
    const tf = path.join(dir, "t.txt"); fs.writeFileSync(tf, tokens.join("\n"));
    const token = crypto.randomBytes(16).toString("hex");
    let port; const agg = aggregate({ port: "0", host: "127.0.0.1", expect: "2", "report-token": token }, p => { port = p; });
    while (!port) await new Promise(r => setTimeout(r, 10));
    // a wrong report token is refused
    const bad = await fetch(`http://127.0.0.1:${port}/report`, { method: "POST", headers: { Authorization: "Bearer " + "x".repeat(32) }, body: "{}" });
    assert.equal(bad.status, 403);
    const args = w => ({ target: topo.target, "tokens-file": tf, scenario: "steady", rate: "40", seconds: "1.5", tasks: "20", "worker-id": w });
    const reps = await Promise.all([run(args("w1")), run(args("w2"))]);
    for (const r of reps) { const c = L.createClient(); const p = await c.request("POST", `http://127.0.0.1:${port}/report`, { headers: { Authorization: "Bearer " + token }, body: r }); c.close(); assert.equal(p.status, 200); }
    const all = await agg;
    const arr = all.rows["steady.arrival"];
    assert.equal(arr.count, reps[0].rows["steady.arrival"].count + reps[1].rows["steady.arrival"].count);
    assert.ok(arr.count >= 110, String(arr.count)); assert.equal(arr.errorRate, 0);
    assert.ok(all.rows.pull.count > 0 && all.rows.pull.errorRate === 0, JSON.stringify(all.rows.pull));
    // the seeded tasks are there (the pulls' snapshot exchange merges, it does not drop them)
    const t = await fetch(topo.target + "/v1/tasks?all=1&limit=1000", { headers: { Authorization: "Bearer " + tokens[0] } });
    const j = await t.json(); assert.ok((Array.isArray(j) ? j : j.tasks).length >= 20, JSON.stringify(j).slice(0, 200));
    const sse = await run({ target: topo.target, "tokens-file": tf, scenario: "sse", connections: "30", rate: "100", seconds: "2", "write-rate": "10" });
    assert.equal(sse.extra.held, 30); assert.equal(sse.extra.failed, 0);
    assert.ok(sse.rows["sse.notify"] && sse.rows["sse.notify"].count > 0, "changed events were timed");
    assert.ok(sse.rows["sse.notify"].p50 >= 90, "the server coalesces changes for 100 ms");
  } finally { await topo.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});
