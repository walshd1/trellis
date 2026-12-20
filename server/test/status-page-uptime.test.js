"use strict";
/* Status page uptime math (package p-edge; src/edge-status.js createSamples, uptimeOf) with a fake clock.
   SU-01  all up → 100 %; one minute down in 24 h → 99.93 %; a partial outage counts half
   SU-02  minutes without a sample after the first one count as down; before the first sample nothing is expected
   SU-03  maintenance minutes are left out of the sums
   SU-04  7-day and 90-day windows from the hourly sums; samples older than the window drop out
   SU-05  bounded: at most 1440 minute samples and 2161 hourly sums per component; a second sample in one minute is ignored;
          a saved store loads back the same (malformed entries dropped)
   SU-06  the sampler: the server's sample() records the effective state (an incident's component state), persisted on stop
   Run: cd server && node --test test/status-page-uptime.test.js */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSamples, createStatus } = require("../src/edge-status");

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 10, 1, 0, 0, 0);
/** Fill comp with code for minutes [from, to) (absolute ms). */
const fill = (s, comp, from, to, code) => { for (let t = from; t < to; t += MIN) s.add(comp, code, t); };

test("SU-01 all up, one minute down, partial outage", () => {
  const s = createSamples();
  fill(s, "api", T0, T0 + DAY, 1);
  const end = T0 + DAY - 1;
  assert.equal(s.uptime("api", DAY, end), 100);
  const s2 = createSamples();
  fill(s2, "api", T0, T0 + DAY - MIN, 1); s2.add("api", 0, T0 + DAY - MIN);
  assert.equal(s2.uptime("api", DAY, end), Math.round(1439 / 1440 * 10000) / 100); // 99.93
  const s3 = createSamples();
  fill(s3, "api", T0, T0 + DAY - 60 * MIN, 1); fill(s3, "api", T0 + DAY - 60 * MIN, T0 + DAY, 3);
  assert.equal(s3.uptime("api", DAY, end), Math.round((1380 + 30) / 1440 * 10000) / 100);
});

test("SU-02 gaps count as down; nothing expected before the first sample", () => {
  const s = createSamples();
  assert.equal(s.uptime("api", DAY, T0), null, "no samples yet");
  fill(s, "api", T0, T0 + 10 * MIN, 1);
  assert.equal(s.uptime("api", DAY, T0 + 10 * MIN - 1), 100, "10 minutes of history, all up");
  // the server stops for 10 minutes, then runs 10 more
  fill(s, "api", T0 + 20 * MIN, T0 + 30 * MIN, 1);
  assert.equal(s.uptime("api", DAY, T0 + 30 * MIN - 1), Math.round(20 / 30 * 10000) / 100);
  assert.equal(s.uptime("nope", DAY, T0), null);
});

test("SU-03 maintenance is left out", () => {
  const s = createSamples();
  fill(s, "api", T0, T0 + 50 * MIN, 1); fill(s, "api", T0 + 50 * MIN, T0 + 100 * MIN, 2);
  assert.equal(s.uptime("api", DAY, T0 + 100 * MIN - 1), 100);
  fill(s, "api", T0 + 100 * MIN, T0 + 110 * MIN, 0);
  assert.equal(s.uptime("api", DAY, T0 + 110 * MIN - 1), Math.round(50 / 60 * 10000) / 100);
  assert.equal(s.uptime("api", 7 * DAY, T0 + 110 * MIN - 1), Math.round(50 / 60 * 10000) / 100, "same from the hourly sums");
});

test("SU-04 7 and 90 days from hourly sums", () => {
  const s = createSamples();
  // 10 days: day 3 has 6 hours down
  fill(s, "api", T0, T0 + 10 * DAY, 1);
  const s2 = createSamples();
  for (let t = T0; t < T0 + 10 * DAY; t += MIN) s2.add("api", t >= T0 + 3 * DAY && t < T0 + 3 * DAY + 6 * HOUR ? 0 : 1, t);
  const end = T0 + 10 * DAY - 1;
  assert.equal(s.uptime("api", 7 * DAY, end), 100);
  assert.equal(s2.uptime("api", 7 * DAY, end), Math.round((7 * 1440 - 360) / (7 * 1440) * 10000) / 100, "day 3 is inside the last 7 days");
  assert.equal(s2.uptime("api", 90 * DAY, end), Math.round((10 * 1440 - 360) / (10 * 1440) * 10000) / 100, "90 days: only the 10 days since the first sample are expected");
  assert.equal(s2.uptime("api", DAY, end), 100, "the outage is older than 24 h");
  const days = s2.days("api", 90, end);
  assert.equal(days.length, 90); assert.equal(days[89], 100); assert.equal(days[89 - 6], 75); assert.equal(days[0], null);
});

test("SU-05 bounded, deduplicated, persistent", () => {
  const s = createSamples();
  fill(s, "api", T0, T0 + 95 * DAY, 1);
  const j = s.toJSON();
  assert.equal(j.c.api.m.length, 1440); assert.equal(j.c.api.h.length, 90 * 24 + 1);
  assert.equal(s.add("api", 0, T0 + 95 * DAY - MIN + 5), false, "a second sample in the same minute is ignored");
  const back = createSamples(JSON.parse(JSON.stringify(Object.assign({}, j, { c: Object.assign({}, j.c, { "bad key!": { m: [[1, 1]] }, web: { m: [["x", 9], [5, 1]], h: [[1, 2]] } }) }))));
  assert.equal(back.uptime("api", DAY, T0 + 95 * DAY - 1), 100);
  assert.deepEqual(back.comps().sort(), ["api", "web"]);
  assert.deepEqual(back.toJSON().c.web, { m: [[5, 1]], h: [] });
});

test("SU-06 the sampler records the effective state and saves it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p-status-u-"));
  const t = { now: T0 };
  try {
    const st = createStatus({ config: { statusPath: "/status" }, dataDir: dir, clock: () => new Date(t.now), probes: { api: async () => true } });
    for (let i = 0; i < 30; i++) { await st.sample(); t.now += MIN; }
    // an incident written to the file the way the admin route does; a fresh instance reads it
    fs.writeFileSync(path.join(dir, "_status.json"), JSON.stringify({ v: 1, feedId: "11111111-1111-4111-8111-111111111111", entries: [{ id: "22222222-2222-4222-8222-222222222222", kind: "incident", title: "x", impact: "critical", status: "investigating", components: { api: "major_outage" }, createdAt: t.now, updatedAt: t.now, updates: [{ at: t.now, status: "investigating", message: "x" }] }] }));
    st.stop();
    const st2 = createStatus({ config: { statusPath: "/status" }, dataDir: dir, clock: () => new Date(t.now), probes: { api: async () => true } });
    for (let i = 0; i < 10; i++) { await st2.sample(); t.now += MIN; }
    const v = await st2.view();
    assert.equal(v.components[0].status, "major_outage");
    assert.equal(v.components[0].uptime["24h"], Math.round(30 / 40 * 10000) / 100, "30 minutes up from the saved samples, 10 down under the incident");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
