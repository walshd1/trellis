/* Worklog upload (js/integrations/issue-sources.js uploadWorklog) posts nothing to a tracker in the sample-data sandbox:
 * the issue sources' fetch / close / reopen are guarded by js/core/sandbox.js sbGuard, their timeEntry / comment are not,
 * so the upload refuses itself.
 *   WS-U01 in the sandbox: no timeEntry / comment call, null and a notice; outside it: the entry is posted
 * Run: node app/test/worklog-sandbox.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "integrations", "issue-sources.js"), "utf8");
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : any()), apply: () => any(), construct: () => any() });

(async () => {
  const calls = [], said = [];
  const task = { id: "t1", title: "Fix it", ext: { system: "gitea", ref: "o/r#1", source: "s1" }, tsd: { "2026-12-01": 600 } };
  const c = {
    console, Promise, Object, Array, String, JSON, Error,
    Sandbox: { active: true },
    S: { tasks: { t1: task } }, saveTask() {},
    W5B: { worklogDelta: (tsd, sent) => (sent ? [] : [{ day: "2026-12-01", seconds: 600 }]), worklogComment: () => "c" },
    Sources: { SOURCES: {} },
    W5BUI: { _h: { IT: (k, fb) => fb, META: () => ({ get: () => [{ id: "s1", type: "gitea" }] }), everyTask: () => [task], net: () => null, say: (k, m) => said.push(m), msgHTML: () => "", directNet: () => true } },
  };
  const ctx = vm.createContext(new Proxy(c, { has: () => true, get: (t, k) => (k in t ? t[k] : k === Symbol.unscopables ? undefined : typeof k === "string" && k in globalThis ? globalThis[k] : any()) }));
  c.globalThis = c; c.window = c;
  vm.runInContext(src, ctx);
  c.Sources.SOURCES.gitea = Object.assign(c.Sources.SOURCES.gitea || {}, { system: "gitea", timeEntry: async () => { calls.push("timeEntry"); }, comment: async () => { calls.push("comment"); } });
  const r = await c.W5BUI.uploadWorklog(null);
  assert.equal(r, null, "refused");
  assert.deepEqual(calls, [], "nothing posted to the tracker");
  assert.ok(said.length === 1 && /sandbox/.test(said[0]), "the user is told why");
  c.Sandbox.active = false;
  const r2 = await c.W5BUI.uploadWorklog(null);
  assert.equal(calls.length, 1, "outside the sandbox the entry is posted");
  assert.equal(r2.posted, 1);
  console.log("  ok - WS-U01 worklog upload posts nothing in the sandbox\n\n1 check passed");
})().catch(e => { console.error(e); process.exit(1); });
