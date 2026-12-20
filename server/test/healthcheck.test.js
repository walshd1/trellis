"use strict";
/**
 * Package o-ops: the container health check (src/healthcheck.js, the image's HEALTHCHECK): a ready primary and a warm
 * standby are healthy; fenced, draining, lock or disk trouble, a wrong answer or no answer are not; the port and path
 * come from the environment. The same check runs in a real container in deploy/test/container.test.js.
 * Ids: OOPS-H01 … OOPS-H02.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { check, verdict } = require("../src/healthcheck");

test("OOPS-H01 verdict: 200 and a standby's 503 are healthy, everything else is not", () => {
  assert.equal(verdict(200, { ready: true, role: "primary" }), 0);
  assert.equal(verdict(503, { ready: false, role: "standby", reason: "standby" }), 0);
  for (const reason of ["fenced", "draining", "lock", "disk"]) assert.equal(verdict(503, { ready: false, role: "primary", reason }), 1, reason);
  assert.equal(verdict(503, { role: "standby", reason: "draining" }), 1, "a draining standby is not healthy");
  assert.equal(verdict(503, null), 1); assert.equal(verdict(500, { role: "standby", reason: "standby" }), 1); assert.equal(verdict(404, null), 1);
});

test("OOPS-H02 check: asks 127.0.0.1:<port><path> from the environment; no answer is unhealthy", async () => {
  let answer = { status: 200, body: "{\"ready\":true,\"role\":\"primary\"}" }; const seen = [];
  const srv = http.createServer((req, res) => { seen.push(req.url); res.writeHead(answer.status, { "Content-Type": "application/json" }); res.end(answer.body); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const port = String(srv.address().port);
  try {
    assert.equal(await check({ PORT: port }), 0);
    answer = { status: 503, body: "{\"ready\":false,\"role\":\"standby\",\"reason\":\"standby\"}" };
    assert.equal(await check({ TRELLIS_HEALTHCHECK_PORT: port, PORT: "1" }), 0);
    answer = { status: 503, body: "{\"ready\":false,\"role\":\"fenced\",\"reason\":\"fenced\"}" };
    assert.equal(await check({ PORT: port }), 1);
    answer = { status: 200, body: "not json" };
    assert.equal(await check({ PORT: port, TRELLIS_HEALTHCHECK_PATH: "health" }), 0);
    assert.deepEqual(seen, ["/ready", "/ready", "/ready", "/health"]);
  } finally { await new Promise(r => srv.close(r)); }
  assert.equal(await check({ PORT: port }), 1, "nothing listening");
});
