"use strict";
// Wave 9 (app js/tasks/repeat-modes.js, js/integrations/microsoft-planner.js): repeat modes reach the server through the vendored engine (W9S-01) and a Planner
// source keeps its "include unassigned tasks" choice (W9S-02).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

const FIXED = new Date(2026, 10, 16, 9, 0, 0);
const clock = () => new Date(FIXED);

describe("wave 9 data", () => {
  let h;
  before(async () => { h = await startApp({}, { clock }); });
  after(() => h.close());

  test("W9S-01 complete: in-place repeat moves the same task; by-date repeat adds no successor", async () => {
    const rule = mode => ({ freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, mode });
    const a = await h.api("POST", "/v1/tasks", { body: { title: "Water plants", props: { status: "next", due: "2026-11-16", recurrence: rule("inPlace") } } });
    const r = await h.api("POST", `/v1/tasks/${a.json.id}/complete`);
    assert.equal(r.status, 200);
    assert.equal(r.json.task.id, a.json.id);
    assert.equal(r.json.task.status, "next");
    assert.equal(r.json.task.due, "2026-11-23");
    assert.equal(r.json.next, null);
    assert.equal(r.json.task.activity.slice(-1)[0].field, "repeat");
    const b = await h.api("POST", "/v1/tasks", { body: { title: "Stand-up notes", props: { status: "next", due: "2026-11-16", recurrence: rule("byDate") } } });
    const r2 = await h.api("POST", `/v1/tasks/${b.json.id}/complete`);
    assert.equal(r2.json.task.status, "done");
    assert.equal(r2.json.next, null);
    const data = (await h.api("GET", "/v1/data")).json;
    assert.equal(Object.values(data.tasks).filter(t => /Water plants|Stand-up notes/.test(t.title)).length, 2, "no copies");
    assert.equal(data.settings.log["2026-11-16"], 2, "both count as completions");
  });

  test("W9S-02 a Planner source keeps includeUnassigned", async () => {
    const put = await h.api("PUT", "/v1/integrations", { body: { sources: [{ type: "planner", projectName: "Planner", planId: "PL1", includeUnassigned: true, token: "t" }] } });
    assert.ok(put.status < 300, "saved: " + put.status);
    const got = (await h.api("GET", "/v1/integrations")).json;
    assert.equal(got.sources[0].includeUnassigned, true);
  });
});
